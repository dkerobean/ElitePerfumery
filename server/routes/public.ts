/** What the public website calls. Never trusts prices from the browser. */
import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { all, get, run } from '../db';
import {
  amountDue,
  checkPromo,
  markPaymentFailed,
  publicProduct,
  quote,
  recordPayment,
  saveDraft,
  submitOrder,
  type OrderInput,
  type OrderRow,
  type ProductRow,
} from '../orders';
import { startPayment, validSignature, verifyPayment } from '../paystack';
import { getSettings, payNowAvailable } from '../settings';
import { bad, bool, normalizePhone, rateLimit, str } from '../util';

export const publicApi = new Hono();

const ip = (c: { req: { header: (n: string) => string | undefined } }) =>
  c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';

const siteUrl = (c: { req: { url: string } }) => process.env.SITE_URL ?? new URL(c.req.url).origin;
const adminUrl = (c: { req: { url: string } }) => process.env.ADMIN_URL ?? siteUrl(c);

publicApi.get('/catalog', (c) => {
  const s = getSettings();
  const products = all<ProductRow>(`SELECT * FROM products WHERE active = 1 ORDER BY sort, created_at`).map(publicProduct);
  c.header('Cache-Control', 'public, max-age=30');
  return c.json({
    products,
    settings: {
      whatsappNumber: s.whatsappNumber,
      whatsappDisplay: s.whatsappDisplay,
      comboPrice: s.comboPrice,
      offerEndsAt: s.offerEndsAt,
      zones: s.zones,
      payNow: payNowAvailable(),
      depositOutsideFixedZones: s.depositOutsideFixedZones,
    },
  });
});

function readOrderInput(b: Record<string, unknown>): OrderInput {
  const source = b.source === 'combo' ? 'combo' : b.source === 'shop' ? 'shop' : bad('Unknown order type.');
  const items = Array.isArray(b.items)
    ? b.items.map((i) => ({ productId: str((i as { productId?: unknown }).productId, 80), qty: Number((i as { qty?: unknown }).qty) }))
    : [];
  return { source, items, zone: str(b.zone, 40), promoCode: str(b.promoCode, 40) || null };
}

/** Price check for the checkout (promo codes). */
publicApi.post('/quote', async (c) => {
  rateLimit(`quote:${ip(c)}`, 60, 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  return c.json(quote(readOrderInput(b)));
});

publicApi.post('/promo', async (c) => {
  rateLimit(`promo:${ip(c)}`, 20, 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const q = quote({ ...readOrderInput(b), promoCode: null });
  const r = checkPromo(str(b.code, 40), q.itemsTotal);
  return c.json(r);
});

/** Saves the order as soon as the delivery form is complete ("not sent yet" in the dashboard). */
publicApi.post('/orders', async (c) => {
  rateLimit(`order:${ip(c)}`, 40, 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = /^[A-Za-z0-9_-]{20,64}$/.test(str(b.token, 64)) ? str(b.token, 64) : randomBytes(18).toString('base64url');
  const ref = str(b.ref, 12) || null;
  // Already sent from this browser (e.g. the send button tapped twice): don't make a second order.
  const sent = ref ? get<OrderRow>(`SELECT * FROM orders WHERE ref = ? AND token = ? AND status != 'draft'`, ref, token) : undefined;
  if (sent) return c.json({ ref: sent.ref, token, status: sent.status, quote: quote(readOrderInput(b)) });

  const r = saveDraft(ref, token, readOrderInput(b), {
    name: str(b.name, 80),
    phone: str(b.phone, 30),
    area: str(b.area, 200),
    marketingOptIn: bool(b.marketingOptIn),
  });
  // `submit: true` saves and sends in one request (used when the customer taps Send on WhatsApp)
  const status = b.submit === true ? submitOrder(r.ref, token, adminUrl(c)).status : 'draft';
  return c.json({ ref: r.ref, token, status, quote: r.quote });
});

const findOrder = (ref: string, token: string) => {
  const o = get<OrderRow>(`SELECT * FROM orders WHERE ref = ?`, ref);
  if (!o || o.token !== token) bad('Order not found.', 404);
  return o;
};

/** The customer tapped "Send on WhatsApp". */
publicApi.post('/orders/:ref/submit', async (c) => {
  rateLimit(`submit:${ip(c)}`, 30, 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const o = submitOrder(c.req.param('ref'), str(b.token, 64), adminUrl(c));
  return c.json({ ref: o.ref, status: o.status });
});

/** Start a Paystack payment: full amount, or the deposit for places without a fixed delivery fee. */
publicApi.post('/orders/:ref/pay', async (c) => {
  rateLimit(`pay:${ip(c)}`, 10, 60_000);
  if (!payNowAvailable()) bad('Online payment isn’t available right now. Please choose pay on delivery.', 409);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const o = findOrder(c.req.param('ref'), str(b.token, 64));
  if (o.status === 'cancelled') bad('This order was cancelled.', 409);
  const s = getSettings();
  const deposit = o.delivery_fee === null && s.depositOutsideFixedZones ? Math.min(s.depositOutsideFixedZones, amountDue(o)) : null;
  const amount = deposit ?? amountDue(o);
  const back = `${siteUrl(c)}/${o.source === 'shop' ? 'shop/' : ''}?paid=${encodeURIComponent(o.ref)}`;
  return c.json(await startPayment(o, amount, back));
});

/** After Paystack sends the customer back: check the payment with Paystack and report the order state. */
publicApi.get('/orders/:ref/status', async (c) => {
  rateLimit(`status:${ip(c)}`, 30, 60_000);
  const o = findOrder(c.req.param('ref'), c.req.query('token') ?? '');
  const pending = all<{ reference: string }>(`SELECT reference FROM payments WHERE order_id = ? AND status = 'pending'`, o.id);
  for (const p of pending) {
    const v = await verifyPayment(p.reference).catch(() => null);
    if (v?.ok) recordPayment(p.reference, v.amount, v.channel, v.raw);
    else if (v?.failed) markPaymentFailed(p.reference, v.raw);
  }
  const now = get<OrderRow>(`SELECT * FROM orders WHERE id = ?`, o.id)!;
  return c.json({ ref: now.ref, status: now.status, paymentStatus: now.payment_status, amountPaid: now.amount_paid, due: amountDue(now) });
});

/** "Tell me when it's back" on sold-out products. */
publicApi.post('/waitlist', async (c) => {
  rateLimit(`wait:${ip(c)}`, 10, 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const phone = normalizePhone(str(b.phone, 30));
  if (!phone) bad('Enter a valid Ghana number, e.g. 024 123 4567.');
  const productId = str(b.productId, 80);
  if (!get(`SELECT 1 FROM products WHERE id = ?`, productId)) bad('Product not found.', 404);
  run(`INSERT INTO waitlist (product_id, phone) VALUES (?, ?) ON CONFLICT(product_id, phone) DO UPDATE SET notified_at = NULL`, productId, phone);
  return c.json({ ok: true });
});

/* ---------------- Paystack webhook ---------------- */

export const webhooks = new Hono();

webhooks.post('/paystack', async (c) => {
  const raw = await c.req.text();
  if (!validSignature(raw, c.req.header('x-paystack-signature'))) return c.text('bad signature', 401);
  const evt = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
  const reference = evt.data?.reference;
  if (reference && (evt.event === 'charge.success' || evt.event === 'charge.failed')) {
    const v = await verifyPayment(reference);
    if (v.ok) recordPayment(reference, v.amount, v.channel, v.raw);
    else if (v.failed) markPaymentFailed(reference, v.raw);
  }
  return c.text('ok');
});
