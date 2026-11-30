/**
 * Text messages (SMS) and ad tracking. Every message is written to the `messages` table first,
 * so the dashboard shows what was sent, what failed and what was skipped.
 *
 * SMS provider: Arkesel (Ghana). Set ARKESEL_API_KEY and SMS_SENDER_ID in the server environment.
 * Without a key, messages are recorded as "skipped" and nothing is sent.
 */
import { createHash } from 'node:crypto';
import { all, run } from './db';
import { integrations } from './settings';
import { intlPhone, normalizePhone, nowIso } from './util';

interface QueueOpts {
  purpose: string;
  orderId?: number | null;
  broadcastId?: number | null;
}

export function queueSms(to: string, body: string, opts: QueueOpts) {
  const local = normalizePhone(to);
  if (!local) return;
  const r = run(
    `INSERT INTO messages (channel, recipient, body, purpose, order_id, broadcast_id) VALUES ('sms', ?, ?, ?, ?, ?)`,
    local,
    body,
    opts.purpose,
    opts.orderId ?? null,
    opts.broadcastId ?? null
  );
  void deliver(Number(r.lastInsertRowid));
}

async function deliver(id: number) {
  const [m] = all<{ recipient: string; body: string }>(`SELECT recipient, body FROM messages WHERE id = ? AND status = 'queued'`, id);
  if (!m) return;
  const key = process.env.ARKESEL_API_KEY;
  if (!key) {
    run(`UPDATE messages SET status = 'skipped', detail = 'No SMS provider set up yet' WHERE id = ?`, id);
    return;
  }
  try {
    const res = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: integrations().smsSender, message: m.body, recipients: [intlPhone(m.recipient)] }),
      signal: AbortSignal.timeout(15_000),
    });
    const text = (await res.text()).slice(0, 300);
    const ok = res.ok && /success/i.test(text);
    run(`UPDATE messages SET status = ?, detail = ?, sent_at = ? WHERE id = ?`, ok ? 'sent' : 'failed', text, nowIso(), id);
  } catch (e) {
    run(`UPDATE messages SET status = 'failed', detail = ? WHERE id = ?`, String(e).slice(0, 300), id);
  }
}

/** Retry anything still queued (e.g. after a restart). */
export function flushQueued() {
  for (const { id } of all<{ id: number }>(`SELECT id FROM messages WHERE channel = 'sms' AND status = 'queued' LIMIT 200`)) void deliver(id);
}

/* ---------------- Meta (Facebook / Instagram) Conversions API ---------------- */

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Tells Meta about a real sale (sent from the server, so ad blockers can't hide it).
 * event_id = the order ref, so Meta merges it with the browser pixel's event for the same order.
 */
export async function reportPurchase(o: { id: number; ref: string; phone: string; total: number; created_at: string }) {
  const pixel = process.env.META_PIXEL_ID;
  const token = process.env.META_ACCESS_TOKEN;
  const r = run(
    `INSERT INTO messages (channel, recipient, body, purpose, order_id) VALUES ('meta', 'Meta ads', ?, 'purchase', ?)`,
    `Purchase ${o.ref}: GH₵${o.total}`,
    o.id
  );
  const id = Number(r.lastInsertRowid);
  if (!pixel || !token) {
    run(`UPDATE messages SET status = 'skipped', detail = 'Meta ads tracking not set up yet' WHERE id = ?`, id);
    return;
  }
  try {
    const body = {
      data: [
        {
          event_name: 'Purchase',
          event_time: Math.floor(Date.now() / 1000),
          event_id: o.ref,
          action_source: 'website',
          user_data: { ph: [sha256(intlPhone(o.phone))], country: [sha256('gh')] },
          custom_data: { currency: 'GHS', value: o.total, order_id: o.ref },
        },
      ],
      ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
    };
    const res = await fetch(`https://graph.facebook.com/v21.0/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = (await res.text()).slice(0, 300);
    run(`UPDATE messages SET status = ?, detail = ?, sent_at = ? WHERE id = ?`, res.ok ? 'sent' : 'failed', text, nowIso(), id);
  } catch (e) {
    run(`UPDATE messages SET status = 'failed', detail = ? WHERE id = ?`, String(e).slice(0, 300), id);
  }
}

/* ---------------- message wording ---------------- */

const SHOP = 'Elite Perfumery';
const first = (name: string | null) => (name ? name.trim().split(/\s+/)[0] : 'there');

export const sms = {
  newOrderAlert: (o: { ref: string; total: number; area: string; phone: string; feeKnown: boolean }, link: string) =>
    `New order ${o.ref}: GH₵${o.total}${o.feeKnown ? '' : ' + delivery'}. ${o.area}. Call ${o.phone}. ${link}`,
  confirmed: (o: { ref: string; name: string | null; due: number; feeKnown: boolean }) =>
    `Hi ${first(o.name)}, your ${SHOP} order ${o.ref} is confirmed.` +
    (o.due > 0 ? ` Amount to pay on delivery: GH₵${o.due}${o.feeKnown ? '' : ' + delivery'}.` : ' It is fully paid.') +
    ` We will text you when it is on the way.`,
  onTheWay: (o: { ref: string; due: number; riderName?: string | null; riderPhone?: string | null }) =>
    `Your ${SHOP} order ${o.ref} is on the way` +
    (o.riderName ? ` with ${o.riderName}${o.riderPhone ? ` (${o.riderPhone})` : ''}` : '') +
    `.` +
    (o.due > 0 ? ` Please have GH₵${o.due} ready.` : ' Nothing to pay, it is already paid.'),
  delivered: (o: { ref: string; name: string | null }) =>
    `Thank you ${first(o.name)}! Your ${SHOP} order ${o.ref} has been delivered. We hope you love it.`,
  backInStock: (productName: string, shopUrl: string) =>
    `Good news from ${SHOP}: ${productName} is back in stock. Order here: ${shopUrl}`,
  paymentReceived: (o: { ref: string; amount: number }) =>
    `${SHOP}: we received your payment of GH₵${o.amount} for order ${o.ref}. Thank you!`,
};
