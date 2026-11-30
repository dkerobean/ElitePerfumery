/** The rider's phone page: their deliveries, "I'm on my way" and "Delivered". */
import { Hono } from 'hono';
import { requireRole } from '../auth';
import { all, get } from '../db';
import { amountDue, changeStatus, orderById, type OrderRow } from '../orders';
import { getSettings } from '../settings';
import { bad, int } from '../util';

export const riderApi = new Hono();
riderApi.use('*', requireRole('rider', 'owner', 'staff'));

const view = (o: OrderRow & { items: string | null }) => ({
  id: o.id,
  ref: o.ref,
  status: o.status,
  name: o.name,
  phone: o.phone,
  area: o.area,
  zone: getSettings().zones.find((z) => z.id === o.zone)?.label ?? o.zone,
  items: o.items,
  due: amountDue(o),
  feeKnown: o.delivery_fee !== null,
  paid: o.payment_status === 'paid',
  cashCollected: o.cash_collected,
  deliveredAt: o.delivered_at,
});

riderApi.get('/orders', (c) => {
  const me = c.get('user');
  const rows = all<OrderRow & { items: string | null }>(
    `SELECT o.*, (SELECT group_concat(qty || ' × ' || name, ', ') FROM order_items WHERE order_id = o.id) items
     FROM orders o WHERE rider_id = ? AND (status IN ('confirmed', 'out_for_delivery') OR (status = 'delivered' AND date(delivered_at) = date('now')))
     ORDER BY status = 'delivered', created_at`,
    me.id
  );
  const cashToday = get<{ n: number }>(
    `SELECT COALESCE(SUM(cash_collected), 0) n FROM orders WHERE rider_id = ? AND status = 'delivered' AND date(delivered_at) = date('now')`,
    me.id
  )!.n;
  return c.json({ orders: rows.map(view), cashToday });
});

const mine = (id: number, userId: number) => {
  const o = orderById(id);
  if (!o || o.rider_id !== userId) bad('This delivery isn’t assigned to you.', 404);
  return o;
};

riderApi.post('/orders/:id/start', (c) => {
  const me = c.get('user');
  const o = mine(Number(c.req.param('id')), me.id);
  changeStatus(o.id, 'out_for_delivery', me.id, { note: `${me.name} is on the way` });
  return c.json({ ok: true });
});

riderApi.post('/orders/:id/delivered', async (c) => {
  const me = c.get('user');
  const o = mine(Number(c.req.param('id')), me.id);
  const b = (await c.req.json().catch(() => ({}))) as { cashCollected?: unknown };
  const cash = int(b.cashCollected);
  if (cash === null || cash < 0) bad('Enter how much cash you collected (0 if it was already paid).');
  if (o.status === 'confirmed') changeStatus(o.id, 'out_for_delivery', me.id);
  changeStatus(o.id, 'delivered', me.id, { cashCollected: cash });
  return c.json({ ok: true });
});
