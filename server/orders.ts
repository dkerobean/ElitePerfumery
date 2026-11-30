/**
 * Order rules in one place: prices are always worked out here from the database (never trusted
 * from the browser), plus status changes, stock, customers and payments.
 */
import { all, get, run, tx } from './db';
import { queueSms, reportPurchase, sms } from './notify';
import { getSettings } from './settings';
import { bad, formatLocal, makeRef, normalizePhone, nowIso } from './util';

export const COMBO_ID = 'black-friday-combo';

export type Status = 'draft' | 'new' | 'confirmed' | 'out_for_delivery' | 'delivered' | 'cancelled';

export interface ProductRow {
  id: string;
  name: string;
  line: string | null;
  category: 'perfume' | 'inspired' | 'body' | 'sets';
  for_who: string;
  vibe: 'fresh' | 'sweet' | 'woody' | null;
  size: string | null;
  price: number | null;
  compare_at: number | null;
  notes: string | null;
  description: string | null;
  img: string | null;
  badge: string | null;
  href: string | null;
  stock: number | null;
  low_stock_at: number;
  sold_out: number;
  active: number;
  sort: number;
}

export const isSoldOut = (p: Pick<ProductRow, 'sold_out' | 'stock'>) => !!p.sold_out || (p.stock !== null && p.stock <= 0);

/** The shape the shop page uses (same fields as src/shop/products.ts). */
export const publicProduct = (p: ProductRow) => ({
  id: p.id,
  name: p.name,
  line: p.line ?? undefined,
  category: p.category,
  for: JSON.parse(p.for_who) as string[],
  vibe: p.vibe ?? undefined,
  size: p.size ?? undefined,
  price: p.price,
  compareAt: p.compare_at ?? undefined,
  notes: p.notes ?? undefined,
  description: p.description ?? undefined,
  img: p.img ?? undefined,
  badge: p.badge ?? undefined,
  href: p.href ?? undefined,
  soldOut: isSoldOut(p) || undefined,
});

/* ---------------- pricing ---------------- */

export interface OrderInput {
  source: 'combo' | 'shop';
  items: { productId: string; qty: number }[];
  zone: string;
  promoCode?: string | null;
}

export interface Quote {
  lines: { productId: string; name: string; unitPrice: number | null; qty: number }[];
  itemsTotal: number;
  hasUnpriced: boolean;
  deliveryFee: number | null;
  discount: number;
  promoCode: string | null;
  promoError: string | null;
  total: number;
}

interface PromoRow {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  label: string | null;
  max_uses: number | null;
  min_total: number | null;
  starts_at: string | null;
  ends_at: string | null;
  active: number;
}

export const promoUses = (code: string) =>
  get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE promo_code = ? AND status NOT IN ('draft', 'cancelled')`, code)!.n;

/** Returns the discount for a code, or an error the customer can read. */
export function checkPromo(raw: string, itemsTotal: number): { code: string; discount: number } | { error: string } {
  const code = raw.trim().toUpperCase();
  const p = get<PromoRow>(`SELECT * FROM promo_codes WHERE code = ?`, code);
  const now = nowIso();
  if (!p || !p.active) return { error: 'That code doesn’t exist or has ended.' };
  if (p.starts_at && now < p.starts_at) return { error: 'That code isn’t active yet.' };
  if (p.ends_at && now > p.ends_at) return { error: 'That code has expired.' };
  if (p.max_uses !== null && promoUses(code) >= p.max_uses) return { error: 'That code has been fully used.' };
  if (p.min_total !== null && itemsTotal < p.min_total) return { error: `That code needs an order of at least GH₵${p.min_total}.` };
  const discount = p.kind === 'percent' ? Math.round((itemsTotal * Math.min(100, p.value)) / 100) : Math.min(p.value, itemsTotal);
  return { code, discount };
}

export function quote(input: OrderInput): Quote {
  const s = getSettings();
  const zone = s.zones.find((z) => z.id === input.zone);
  if (!zone) bad('Choose where we should deliver.');

  let lines: Quote['lines'];
  if (input.source === 'combo') {
    const combo = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, COMBO_ID);
    if (combo && isSoldOut(combo)) bad('Sorry, the combo box is sold out.', 409);
    lines = [{ productId: COMBO_ID, name: `${s.comboName} Box`, unitPrice: s.comboPrice, qty: 1 }];
  } else {
    if (!input.items.length) bad('Your bag is empty.');
    if (input.items.length > 40) bad('That’s too many different items for one order.');
    lines = input.items.map(({ productId, qty }) => {
      const p = get<ProductRow>(`SELECT * FROM products WHERE id = ? AND active = 1`, productId);
      if (!p || p.href) bad('Something in your bag is no longer available. Please refresh the page.', 409);
      if (isSoldOut(p)) bad(`Sorry, ${p.name} has just sold out.`, 409);
      const q = Math.round(qty);
      if (!(q >= 1 && q <= 20)) bad('Quantities must be between 1 and 20.');
      return { productId: p.id, name: [p.line, p.name].filter(Boolean).join(' '), unitPrice: p.price, qty: q };
    });
  }

  const itemsTotal = lines.reduce((n, l) => n + (l.unitPrice ?? 0) * l.qty, 0);
  const hasUnpriced = lines.some((l) => l.unitPrice === null);
  let discount = 0;
  let promoCode: string | null = null;
  let promoError: string | null = null;
  if (input.promoCode?.trim()) {
    const r = checkPromo(input.promoCode, itemsTotal);
    if ('error' in r) promoError = r.error;
    else ({ discount, code: promoCode } = r);
  }
  const deliveryFee = zone.fee;
  return { lines, itemsTotal, hasUnpriced, deliveryFee, discount, promoCode, promoError, total: itemsTotal - discount + (deliveryFee ?? 0) };
}

/* ---------------- saving orders from the website ---------------- */

export interface DeliveryInput {
  name: string;
  phone: string;
  area: string;
  marketingOptIn: boolean;
}

/**
 * Saves (or updates) a not-yet-sent order as soon as the customer has filled in valid details.
 * A draft can only be changed by the browser that made it (it holds the secret token).
 */
export function saveDraft(ref: string | null, token: string, input: OrderInput, d: DeliveryInput) {
  const phone = normalizePhone(d.phone);
  if (!phone) bad('Enter a valid Ghana number, e.g. 024 123 4567.');
  if (d.area.length < 3) bad('Enter your area and a nearby landmark.');
  const q = quote(input);

  return tx(() => {
    const existing = ref ? get<{ id: number; token: string; status: Status }>(`SELECT id, token, status FROM orders WHERE ref = ?`, ref) : undefined;
    const canUpdate = existing && existing.token === token && existing.status === 'draft';
    let id: number;
    let outRef: string;
    const fields = [
      input.source, d.name || null, phone, input.zone, d.area, q.itemsTotal, q.hasUnpriced, q.deliveryFee, q.discount, q.promoCode, q.total, d.marketingOptIn,
    ];
    if (canUpdate) {
      id = existing.id;
      outRef = ref!;
      run(
        `UPDATE orders SET source=?, name=?, phone=?, zone=?, area=?, items_total=?, has_unpriced=?, delivery_fee=?, discount=?, promo_code=?, total=?,
         marketing_opt_in=?, updated_at=datetime('now') WHERE id=?`,
        ...fields,
        id
      );
      run(`DELETE FROM order_items WHERE order_id = ?`, id);
    } else {
      // keep the browser's ref if it's free, so the WhatsApp message and dashboard always match
      outRef = ref && /^EP-\d{4,7}$/.test(ref) && !existing ? ref : makeRef((r) => !!get(`SELECT 1 FROM orders WHERE ref = ?`, r));
      const r = run(
        `INSERT INTO orders (ref, token, source, name, phone, zone, area, items_total, has_unpriced, delivery_fee, discount, promo_code, total, marketing_opt_in)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        outRef,
        token,
        ...fields
      );
      id = Number(r.lastInsertRowid);
      addEvent(id, null, 'created', 'Customer filled in the order form');
    }
    for (const l of q.lines) {
      run(`INSERT INTO order_items (order_id, product_id, name, unit_price, qty) VALUES (?, ?, ?, ?, ?)`, id, l.productId, l.name, l.unitPrice, l.qty);
    }
    return { id, ref: outRef, quote: q };
  });
}

export function addEvent(orderId: number, userId: number | null, kind: string, note?: string | null) {
  run(`INSERT INTO order_events (order_id, user_id, kind, note) VALUES (?, ?, ?, ?)`, orderId, userId, kind, note ?? null);
}

export interface OrderRow {
  id: number;
  ref: string;
  token: string;
  source: 'combo' | 'shop';
  status: Status;
  customer_id: number | null;
  name: string | null;
  phone: string;
  zone: string;
  area: string;
  items_total: number;
  has_unpriced: number;
  delivery_fee: number | null;
  discount: number;
  promo_code: string | null;
  total: number;
  payment_method: 'cod' | 'online';
  payment_status: 'unpaid' | 'pending' | 'part_paid' | 'paid' | 'refunded';
  amount_paid: number;
  rider_id: number | null;
  cash_collected: number | null;
  stock_applied: number;
  marketing_opt_in: number;
  staff_notes: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  delivered_at: string | null;
}

export const orderById = (id: number) => get<OrderRow>(`SELECT * FROM orders WHERE id = ?`, id);
export const amountDue = (o: Pick<OrderRow, 'total' | 'amount_paid'>) => Math.max(0, o.total - o.amount_paid);

function upsertCustomer(o: OrderRow) {
  const existing = get<{ id: number; name: string | null; marketing_opt_in: number }>(`SELECT id, name, marketing_opt_in FROM customers WHERE phone = ?`, o.phone);
  if (existing) {
    run(
      `UPDATE customers SET name = COALESCE(?, name), marketing_opt_in = MAX(marketing_opt_in, ?) WHERE id = ?`,
      o.name,
      o.marketing_opt_in,
      existing.id
    );
    return existing.id;
  }
  return Number(run(`INSERT INTO customers (phone, name, marketing_opt_in) VALUES (?, ?, ?)`, o.phone, o.name, o.marketing_opt_in).lastInsertRowid);
}

/** The customer tapped "Send on WhatsApp": the order moves from "not sent" to "new" and the shop is alerted. */
export function submitOrder(ref: string, token: string, adminUrl: string) {
  const o = get<OrderRow>(`SELECT * FROM orders WHERE ref = ?`, ref);
  if (!o || o.token !== token) bad('Order not found.', 404);
  if (o.status !== 'draft') return o;
  const customerId = upsertCustomer(o);
  run(`UPDATE orders SET status = 'new', customer_id = ?, submitted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, customerId, o.id);
  addEvent(o.id, null, 'status:new', 'Customer sent the order on WhatsApp');
  for (const to of getSettings().alertPhones) {
    queueSms(
      to,
      sms.newOrderAlert({ ref: o.ref, total: o.total, area: o.area, phone: formatLocal(o.phone), feeKnown: o.delivery_fee !== null }, `${adminUrl}/admin/#/orders/${o.id}`),
      { purpose: 'new order alert', orderId: o.id }
    );
  }
  return orderById(o.id)!;
}

/* ---------------- stock ---------------- */

export function moveStock(productId: string, delta: number, reason: string, orderId: number | null, userId: number | null) {
  const p = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, productId);
  if (!p || p.stock === null || delta === 0) return;
  const before = p.stock;
  const after = before + delta;
  run(`UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?`, after, productId);
  run(`INSERT INTO stock_moves (product_id, delta, reason, order_id, user_id) VALUES (?, ?, ?, ?, ?)`, productId, delta, reason, orderId, userId);
  afterStockChange({ ...p, stock: before }, { ...p, stock: after });
}

/** Low-stock alerts to the shop, and back-in-stock texts to customers who asked. */
export function afterStockChange(before: ProductRow, after: ProductRow) {
  const s = getSettings();
  if (after.stock !== null && before.stock !== null && before.stock > after.low_stock_at && after.stock <= after.low_stock_at) {
    for (const to of s.alertPhones) {
      queueSms(to, `Low stock: ${after.name} has ${Math.max(0, after.stock)} left.`, { purpose: 'low stock alert' });
    }
  }
  if (isSoldOut(before) && !isSoldOut(after) && after.active) notifyWaitlist(after);
}

function notifyWaitlist(p: ProductRow) {
  const siteUrl = process.env.SITE_URL ?? '';
  const waiting = all<{ id: number; phone: string }>(`SELECT id, phone FROM waitlist WHERE product_id = ? AND notified_at IS NULL`, p.id);
  for (const w of waiting) {
    queueSms(w.phone, sms.backInStock([p.line, p.name].filter(Boolean).join(' '), `${siteUrl}/shop/`), { purpose: 'back in stock' });
    run(`UPDATE waitlist SET notified_at = datetime('now') WHERE id = ?`, w.id);
  }
}

const HOLDS_STOCK: Status[] = ['confirmed', 'out_for_delivery', 'delivered'];

function syncStock(o: OrderRow, next: Status, userId: number | null) {
  const items = all<{ product_id: string; qty: number }>(`SELECT product_id, qty FROM order_items WHERE order_id = ?`, o.id);
  if (HOLDS_STOCK.includes(next) && !o.stock_applied) {
    for (const i of items) moveStock(i.product_id, -i.qty, `Order ${o.ref}`, o.id, userId);
    run(`UPDATE orders SET stock_applied = 1 WHERE id = ?`, o.id);
  } else if (!HOLDS_STOCK.includes(next) && o.stock_applied) {
    for (const i of items) moveStock(i.product_id, i.qty, `Order ${o.ref} ${next === 'cancelled' ? 'cancelled' : 'reopened'}`, o.id, userId);
    run(`UPDATE orders SET stock_applied = 0 WHERE id = ?`, o.id);
  }
}

/* ---------------- status changes ---------------- */

export const NEXT: Record<Status, Status[]> = {
  draft: ['new', 'cancelled'],
  new: ['confirmed', 'cancelled'],
  confirmed: ['out_for_delivery', 'new', 'cancelled'],
  out_for_delivery: ['delivered', 'confirmed', 'cancelled'],
  delivered: ['out_for_delivery'],
  cancelled: ['new'],
};

export const STATUS_WORDS: Record<Status, string> = {
  draft: 'Not sent yet',
  new: 'New',
  confirmed: 'Confirmed',
  out_for_delivery: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function changeStatus(id: number, next: Status, userId: number | null, extra: { cashCollected?: number | null; note?: string | null } = {}) {
  const o = orderById(id);
  if (!o) bad('Order not found.', 404);
  if (o.status === next) return o;
  if (!NEXT[o.status].includes(next)) bad(`An order that is “${STATUS_WORDS[o.status]}” can’t be moved to “${STATUS_WORDS[next]}”.`, 409);
  if (next === 'out_for_delivery' && !o.rider_id) bad('Choose a rider first.');

  tx(() => {
    if (o.status === 'draft' && next !== 'cancelled') {
      run(`UPDATE orders SET customer_id = ?, submitted_at = COALESCE(submitted_at, datetime('now')) WHERE id = ?`, upsertCustomer(o), id);
    }
    syncStock(o, next, userId);
    run(
      `UPDATE orders SET status = ?, updated_at = datetime('now'),
       delivered_at = CASE WHEN ? = 'delivered' THEN datetime('now') WHEN ? = 'out_for_delivery' THEN NULL ELSE delivered_at END,
       cash_collected = CASE WHEN ? = 'delivered' THEN ? WHEN ? = 'out_for_delivery' THEN NULL ELSE cash_collected END
       WHERE id = ?`,
      next,
      next,
      next,
      next,
      extra.cashCollected ?? null,
      next,
      id
    );
    addEvent(id, userId, `status:${next}`, extra.note ?? (next === 'delivered' && extra.cashCollected != null ? `Cash collected: GH₵${extra.cashCollected}` : null));
  });

  const after = orderById(id)!;
  const s = getSettings();
  const forward = NEXT[o.status][0] === next; // only text customers on forward moves, not undo
  if (s.smsUpdates && forward) {
    const due = amountDue(after);
    if (next === 'confirmed') queueSms(after.phone, sms.confirmed({ ref: after.ref, name: after.name, due, feeKnown: after.delivery_fee !== null }), { purpose: 'order confirmed', orderId: id });
    if (next === 'out_for_delivery') {
      const rider = get<{ name: string; phone: string }>(`SELECT name, phone FROM users WHERE id = ?`, after.rider_id);
      queueSms(after.phone, sms.onTheWay({ ref: after.ref, due, riderName: rider?.name, riderPhone: rider ? formatLocal(rider.phone) : null }), {
        purpose: 'on the way',
        orderId: id,
      });
    }
    if (next === 'delivered') queueSms(after.phone, sms.delivered({ ref: after.ref, name: after.name }), { purpose: 'delivered', orderId: id });
  }
  if (next === 'delivered' && !get(`SELECT 1 FROM messages WHERE channel = 'meta' AND order_id = ?`, id)) void reportPurchase(after);
  return after;
}

/** Sets the delivery fee for places without a fixed fee (agreed on WhatsApp) and updates the total. */
export function setDeliveryFee(id: number, fee: number | null, userId: number) {
  const o = orderById(id);
  if (!o) bad('Order not found.', 404);
  if (fee !== null && (fee < 0 || fee > 5000)) bad('Enter a delivery fee between 0 and 5,000.');
  run(
    `UPDATE orders SET delivery_fee = ?, total = items_total - discount + ?, updated_at = datetime('now') WHERE id = ?`,
    fee,
    fee ?? 0,
    id
  );
  addEvent(id, userId, 'fee', fee === null ? 'Delivery fee cleared' : `Delivery fee set to GH₵${fee}`);
  return orderById(id)!;
}

/* ---------------- payments ---------------- */

export function recordPayment(reference: string, amount: number, channel: string | null, raw: unknown) {
  const p = get<{ id: number; order_id: number; status: string }>(`SELECT id, order_id, status FROM payments WHERE reference = ?`, reference);
  if (!p || p.status === 'success') return; // unknown or already counted (webhooks can repeat)
  tx(() => {
    run(`UPDATE payments SET status = 'success', amount = ?, channel = ?, raw = ?, updated_at = datetime('now') WHERE id = ?`, amount, channel, JSON.stringify(raw).slice(0, 4000), p.id);
    const o = orderById(p.order_id)!;
    const paid = o.amount_paid + amount;
    run(
      `UPDATE orders SET amount_paid = ?, payment_method = 'online', payment_status = ?, updated_at = datetime('now') WHERE id = ?`,
      paid,
      paid >= o.total && o.delivery_fee !== null ? 'paid' : 'part_paid',
      o.id
    );
    addEvent(o.id, null, 'payment', `Paid GH₵${amount} online${channel ? ` (${channel === 'mobile_money' ? 'Mobile Money' : channel})` : ''}`);
  });
  const o = orderById(p.order_id)!;
  queueSms(o.phone, sms.paymentReceived({ ref: o.ref, amount }), { purpose: 'payment received', orderId: o.id });
  if (o.status === 'draft') submitOrder(o.ref, o.token, process.env.ADMIN_URL ?? '');
  const now = orderById(o.id)!;
  if (now.status === 'new') changeStatus(o.id, 'confirmed', null, { note: 'Confirmed automatically after payment' });
}

export function markPaymentFailed(reference: string, raw: unknown) {
  run(`UPDATE payments SET status = 'failed', raw = ?, updated_at = datetime('now') WHERE reference = ? AND status = 'pending'`, JSON.stringify(raw).slice(0, 4000), reference);
}
