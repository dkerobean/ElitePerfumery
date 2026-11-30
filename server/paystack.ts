/**
 * Paystack (Mobile Money + cards, Ghana). Needs PAYSTACK_SECRET_KEY in the server environment;
 * a key starting sk_test_ uses Paystack's test mode, so no real money moves.
 * Webhook URL to give Paystack: https://<your-domain>/api/webhooks/paystack
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { run } from './db';
import { bad } from './util';

const API = 'https://api.paystack.co';
const key = () => process.env.PAYSTACK_SECRET_KEY ?? '';

export async function startPayment(o: { id: number; ref: string; phone: string }, amount: number, callbackUrl: string) {
  if (!key()) bad('Online payment isn’t set up yet. Please choose pay on delivery.', 409);
  if (amount <= 0) bad('Nothing to pay on this order.', 409);
  const reference = `${o.ref}-${randomBytes(4).toString('hex')}`;
  const res = await fetch(`${API}/transaction/initialize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // Paystack requires an email; customers here order by phone, so we use a stand-in address.
      email: `${o.phone}@${process.env.PAYSTACK_EMAIL_DOMAIN ?? 'customers.eliteperfumery.com'}`,
      amount: amount * 100, // pesewas
      currency: 'GHS',
      reference,
      callback_url: callbackUrl,
      channels: ['mobile_money', 'card'],
      metadata: { order_ref: o.ref },
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => bad('Couldn’t reach the payment service. Please try again or pay on delivery.', 409));
  const body = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: { authorization_url?: string } };
  if (!res.ok || !body.status || !body.data?.authorization_url) bad(`Payment couldn’t start: ${body.message ?? 'unknown error'}`, 409);
  run(`INSERT INTO payments (order_id, provider, reference, amount) VALUES (?, 'paystack', ?, ?)`, o.id, reference, amount);
  run(`UPDATE orders SET payment_status = CASE WHEN payment_status = 'unpaid' THEN 'pending' ELSE payment_status END WHERE id = ?`, o.id);
  return { url: body.data.authorization_url, reference };
}

/** Asks Paystack directly whether a payment succeeded (never trust the browser's word for it). */
export async function verifyPayment(reference: string) {
  const res = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key()}` },
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as { data?: { status?: string; amount?: number; currency?: string; channel?: string } };
  const d = body.data;
  return {
    ok: res.ok && d?.status === 'success' && d.currency === 'GHS',
    failed: d?.status === 'failed' || d?.status === 'abandoned',
    amount: Math.round((d?.amount ?? 0) / 100),
    channel: d?.channel ?? null,
    raw: body,
  };
}

export function validSignature(rawBody: string, signature: string | undefined) {
  if (!key() || !signature) return false;
  const expected = createHmac('sha512', key()).update(rawBody).digest('hex');
  return expected.length === signature.length && timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
