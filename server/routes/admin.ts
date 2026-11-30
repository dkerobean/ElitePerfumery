/** Dashboard API (owner and staff). Riders use routes/rider.ts. */
import { Hono } from 'hono';
import { checkPassword, endSession, hashPassword, requireRole, startSession, validatePassword, type Role } from '../auth';
import { all, get, run, tx } from '../db';
import { saveProductPhoto, type Fit } from '../images';
import { queueSms } from '../notify';
import {
  COMBO_ID,
  NEXT,
  STATUS_WORDS,
  addEvent,
  afterStockChange,
  amountDue,
  changeStatus,
  isSoldOut,
  moveStock,
  orderById,
  promoUses,
  setDeliveryFee,
  type OrderRow,
  type ProductRow,
  type Status,
} from '../orders';
import { getSettings, integrations, saveSettings, type ShopSettings } from '../settings';
import { bad, bool, int, normalizePhone, optStr, rateLimit, str } from '../util';

export const authApi = new Hono();

authApi.post('/login', async (c) => {
  const ipKey = c.req.header('x-forwarded-for') ?? 'local';
  rateLimit(`login:${ipKey}`, 10, 5 * 60_000);
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const phone = normalizePhone(str(b.phone, 30));
  const u = phone ? get<{ id: number; password_hash: string; active: number }>(`SELECT id, password_hash, active FROM users WHERE phone = ?`, phone) : undefined;
  if (!u || !u.active || !checkPassword(str(b.password, 200), u.password_hash)) bad('That phone number and password don’t match. Please try again.', 401);
  startSession(c, u.id);
  return c.json({ ok: true });
});

authApi.post('/logout', (c) => {
  endSession(c);
  return c.json({ ok: true });
});

authApi.get('/me', requireRole('owner', 'staff', 'rider'), (c) => c.json(c.get('user')));

export const adminApi = new Hono();
adminApi.use('*', requireRole('owner', 'staff'));
const ownerOnly = requireRole('owner');

const body = async (c: { req: { json: () => Promise<unknown> } }) => ((await c.req.json().catch(() => ({}))) as Record<string, unknown>) ?? {};
const zoneLabel = (id: string) => getSettings().zones.find((z) => z.id === id)?.label ?? id;

/* ---------------- home ---------------- */

adminApi.get('/summary', (c) => {
  const count = (status: Status) => get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE status = ?`, status)!.n;
  const today = get<{ n: number; total: number }>(
    `SELECT COUNT(*) n, COALESCE(SUM(total), 0) total FROM orders WHERE status = 'delivered' AND date(delivered_at) = date('now')`
  )!;
  const received = get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE status != 'draft' AND date(submitted_at) = date('now')`)!.n;
  const notSent = get<{ n: number }>(
    `SELECT COUNT(*) n FROM orders o WHERE status = 'draft' AND created_at > datetime('now', '-2 days')
     AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.phone = o.phone AND x.status != 'draft' AND x.created_at >= o.created_at)`
  )!.n;
  const lowStock = all<{ id: string; name: string; line: string | null; stock: number }>(
    `SELECT id, name, line, stock FROM products WHERE active = 1 AND stock IS NOT NULL AND stock <= low_stock_at ORDER BY stock, name LIMIT 20`
  );
  const unpricedFees = get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE status IN ('new', 'confirmed') AND delivery_fee IS NULL`)!.n;
  return c.json({
    new: count('new'),
    confirmed: count('confirmed'),
    onTheWay: count('out_for_delivery'),
    notSent,
    receivedToday: received,
    deliveredToday: today.n,
    salesToday: today.total,
    lowStock,
    feesToAgree: unpricedFees,
    integrations: integrations(),
  });
});

/* ---------------- orders ---------------- */

const listRow = (o: OrderRow & { rider_name: string | null; items: string | null; ordered_later: number }) => ({
  id: o.id,
  ref: o.ref,
  status: o.status,
  statusWords: STATUS_WORDS[o.status],
  source: o.source,
  name: o.name,
  phone: o.phone,
  area: o.area,
  zone: zoneLabel(o.zone),
  total: o.total,
  due: amountDue(o),
  feeKnown: o.delivery_fee !== null,
  paymentStatus: o.payment_status,
  riderName: o.rider_name,
  items: o.items,
  createdAt: o.created_at,
  submittedAt: o.submitted_at,
  orderedLater: !!o.ordered_later,
});

adminApi.get('/orders', (c) => {
  const status = c.req.query('status') ?? 'new';
  const q = (c.req.query('q') ?? '').trim();
  const where: string[] = [];
  const args: unknown[] = [];
  if (status !== 'all') {
    where.push('o.status = ?');
    args.push(status);
  }
  if (q) {
    const digits = q.replace(/\D/g, '');
    where.push(`(o.ref LIKE ? OR o.name LIKE ? OR o.area LIKE ?${digits.length >= 3 ? ' OR o.phone LIKE ?' : ''})`);
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
    if (digits.length >= 3) args.push(`%${digits.replace(/^233/, '0').replace(/^(?!0)/, '')}%`);
  }
  const rows = all<OrderRow & { rider_name: string | null; items: string | null; ordered_later: number }>(
    `SELECT o.*, u.name rider_name,
       (SELECT group_concat(qty || ' × ' || name, ', ') FROM order_items WHERE order_id = o.id) items,
       EXISTS (SELECT 1 FROM orders x WHERE x.phone = o.phone AND x.status != 'draft' AND x.created_at >= o.created_at AND x.id != o.id) ordered_later
     FROM orders o LEFT JOIN users u ON u.id = o.rider_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY ${status === 'delivered' ? 'o.delivered_at' : 'o.created_at'} DESC LIMIT 200`,
    ...args
  );
  const counts = Object.fromEntries(all<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM orders GROUP BY status`).map((r) => [r.status, r.n]));
  return c.json({ orders: rows.map(listRow), counts });
});

function orderDetail(id: number) {
  const o = orderById(id);
  if (!o) bad('Order not found.', 404);
  const rider = o.rider_id ? get<{ id: number; name: string; phone: string }>(`SELECT id, name, phone FROM users WHERE id = ?`, o.rider_id) : null;
  return {
    ...listRow({ ...o, rider_name: rider?.name ?? null, items: null, ordered_later: 0 }),
    zoneId: o.zone,
    itemsTotal: o.items_total,
    hasUnpriced: !!o.has_unpriced,
    deliveryFee: o.delivery_fee,
    discount: o.discount,
    promoCode: o.promo_code,
    amountPaid: o.amount_paid,
    paymentMethod: o.payment_method,
    cashCollected: o.cash_collected,
    staffNotes: o.staff_notes,
    deliveredAt: o.delivered_at,
    rider,
    customerId: o.customer_id,
    marketingOptIn: !!o.marketing_opt_in,
    next: NEXT[o.status],
    items: all(`SELECT product_id productId, name, unit_price unitPrice, qty FROM order_items WHERE order_id = ?`, id),
    events: all(
      `SELECT e.kind, e.note, e.at, u.name byName FROM order_events e LEFT JOIN users u ON u.id = e.user_id WHERE order_id = ? ORDER BY e.id DESC`,
      id
    ),
    payments: all(`SELECT reference, amount, status, channel, created_at createdAt FROM payments WHERE order_id = ? ORDER BY id DESC`, id),
    messages: all(`SELECT body, status, detail, purpose, created_at createdAt FROM messages WHERE order_id = ? ORDER BY id DESC`, id),
    customerOrders: o.customer_id ? get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE customer_id = ? AND status != 'draft'`, o.customer_id)!.n : 0,
  };
}

adminApi.get('/orders/:id', (c) => c.json(orderDetail(Number(c.req.param('id')))));

adminApi.post('/orders/:id/status', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await body(c);
  const user = c.get('user');
  const next = str(b.status, 30) as Status;
  if (!(next in STATUS_WORDS)) bad('Unknown status.');
  if (b.riderId !== undefined) {
    const riderId = int(b.riderId);
    if (riderId !== null && !get(`SELECT 1 FROM users WHERE id = ? AND active = 1`, riderId)) bad('That rider wasn’t found.');
    run(`UPDATE orders SET rider_id = ?, updated_at = datetime('now') WHERE id = ?`, riderId, id);
    if (riderId) addEvent(id, user.id, 'rider', `Rider: ${get<{ name: string }>(`SELECT name FROM users WHERE id = ?`, riderId)!.name}`);
  }
  const cash = int(b.cashCollected);
  if (next === 'delivered' && cash !== null && (cash < 0 || cash > 100000)) bad('Enter the cash amount collected.');
  changeStatus(id, next, user.id, { cashCollected: cash, note: optStr(b.note, 300) });
  return c.json(orderDetail(id));
});

adminApi.patch('/orders/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await body(c);
  const user = c.get('user');
  if (!orderById(id)) bad('Order not found.', 404);
  if ('deliveryFee' in b) setDeliveryFee(id, int(b.deliveryFee), user.id);
  if ('staffNotes' in b) run(`UPDATE orders SET staff_notes = ?, updated_at = datetime('now') WHERE id = ?`, optStr(b.staffNotes, 1000), id);
  if ('riderId' in b) {
    const riderId = int(b.riderId);
    run(`UPDATE orders SET rider_id = ?, updated_at = datetime('now') WHERE id = ?`, riderId, id);
    addEvent(id, user.id, 'rider', riderId ? `Rider: ${get<{ name: string }>(`SELECT name FROM users WHERE id = ?`, riderId)?.name ?? ''}` : 'Rider removed');
  }
  if ('paidCash' in b) {
    // money received by MoMo transfer or cash outside the website
    const amt = int(b.paidCash);
    if (amt === null || amt <= 0) bad('Enter the amount received.');
    const o = orderById(id)!;
    const paid = o.amount_paid + amt;
    run(
      `UPDATE orders SET amount_paid = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ?`,
      paid,
      paid >= o.total && o.delivery_fee !== null ? 'paid' : 'part_paid',
      id
    );
    addEvent(id, user.id, 'payment', `Payment recorded by staff: GH₵${amt}`);
  }
  return c.json(orderDetail(id));
});

adminApi.get('/riders', (c) => c.json(all(`SELECT id, name, phone, role FROM users WHERE active = 1 AND role IN ('rider', 'owner', 'staff') ORDER BY role = 'rider' DESC, name`)));

/* ---------------- products ---------------- */

const adminProduct = (p: ProductRow & { waiting?: number }) => ({
  id: p.id,
  name: p.name,
  line: p.line,
  category: p.category,
  for: JSON.parse(p.for_who) as string[],
  vibe: p.vibe,
  size: p.size,
  price: p.price,
  compareAt: p.compare_at,
  notes: p.notes,
  description: p.description,
  img: p.img,
  badge: p.badge,
  href: p.href,
  stock: p.stock,
  lowStockAt: p.low_stock_at,
  soldOutSwitch: !!p.sold_out,
  soldOut: isSoldOut(p),
  active: !!p.active,
  sort: p.sort,
  waiting: p.waiting ?? 0,
});

adminApi.get('/products', (c) =>
  c.json(
    all<ProductRow & { waiting: number }>(
      `SELECT p.*, (SELECT COUNT(*) FROM waitlist w WHERE w.product_id = p.id AND w.notified_at IS NULL) waiting FROM products p ORDER BY active DESC, sort, created_at`
    ).map(adminProduct)
  )
);

adminApi.get('/products/:id', (c) => {
  const p = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, c.req.param('id'));
  if (!p) bad('Product not found.', 404);
  return c.json({
    ...adminProduct({ ...p, waiting: get<{ n: number }>(`SELECT COUNT(*) n FROM waitlist WHERE product_id = ? AND notified_at IS NULL`, p.id)!.n }),
    moves: all(
      `SELECT m.delta, m.reason, m.at, u.name byName FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id WHERE product_id = ? ORDER BY m.id DESC LIMIT 30`,
      p.id
    ),
    sold: get<{ n: number }>(
      `SELECT COALESCE(SUM(i.qty), 0) n FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = ? AND o.status = 'delivered'`,
      p.id
    )!.n,
  });
});

const CATS = ['perfume', 'inspired', 'body', 'sets'];
const VIBES = ['fresh', 'sweet', 'woody'];
const FORS = ['him', 'her', 'unisex'];

function readProduct(b: Record<string, unknown>) {
  const name = str(b.name, 120);
  if (!name) bad('Give the product a name.');
  const category = CATS.includes(str(b.category)) ? str(b.category) : 'perfume';
  const vibe = VIBES.includes(str(b.vibe)) ? str(b.vibe) : null;
  const forWho = Array.isArray(b.for) ? b.for.filter((f): f is string => FORS.includes(f as string)) : [];
  const price = int(b.price);
  if (price !== null && (price < 0 || price > 1_000_000)) bad('Enter a price in cedis, e.g. 350.');
  const tracks = bool(b.countStock);
  return {
    name,
    line: optStr(b.line, 80),
    category,
    for_who: JSON.stringify(forWho.length ? forWho : ['unisex']),
    vibe,
    size: optStr(b.size, 80),
    price,
    compare_at: int(b.compareAt),
    notes: optStr(b.notes, 200),
    description: optStr(b.description, 2000),
    badge: optStr(b.badge, 30),
    low_stock_at: Math.max(0, int(b.lowStockAt) ?? getSettings().lowStockDefault),
    sold_out: bool(b.soldOutSwitch),
    active: b.active === undefined ? true : bool(b.active),
    tracks,
    stock: tracks ? Math.max(0, int(b.stock) ?? 0) : null,
  };
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'product';

adminApi.post('/products', async (c) => {
  const p = readProduct(await body(c));
  let id = slug([p.line, p.name].filter(Boolean).join(' '));
  for (let i = 2; get(`SELECT 1 FROM products WHERE id = ?`, id); i++) id = `${slug([p.line, p.name].filter(Boolean).join(' '))}-${i}`;
  const minSort = get<{ s: number }>(`SELECT COALESCE(MIN(sort), 0) s FROM products`)!.s;
  run(
    `INSERT INTO products (id, name, line, category, for_who, vibe, size, price, compare_at, notes, description, badge, stock, low_stock_at, sold_out, active, sort)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, p.name, p.line, p.category, p.for_who, p.vibe, p.size, p.price, p.compare_at, p.notes, p.description, p.badge, p.stock, p.low_stock_at, p.sold_out, p.active,
    minSort - 1 // new products show first
  );
  if (p.stock) run(`INSERT INTO stock_moves (product_id, delta, reason, user_id) VALUES (?, ?, 'Starting stock', ?)`, id, p.stock, c.get('user').id);
  return c.json(adminProduct(get<ProductRow>(`SELECT * FROM products WHERE id = ?`, id)!));
});

adminApi.patch('/products/:id', async (c) => {
  const id = c.req.param('id');
  const before = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, id);
  if (!before) bad('Product not found.', 404);
  const p = readProduct(await body(c));
  const user = c.get('user');
  tx(() => {
    run(
      `UPDATE products SET name=?, line=?, category=?, for_who=?, vibe=?, size=?, price=?, compare_at=?, notes=?, description=?, badge=?,
       low_stock_at=?, sold_out=?, active=?, updated_at=datetime('now') WHERE id=?`,
      p.name, p.line, p.category, p.for_who, p.vibe, p.size, p.price, p.compare_at, p.notes, p.description, p.badge, p.low_stock_at, p.sold_out, p.active, id
    );
    if (!p.tracks && before.stock !== null) run(`UPDATE products SET stock = NULL WHERE id = ?`, id);
    if (p.tracks && before.stock === null) {
      run(`UPDATE products SET stock = ? WHERE id = ?`, p.stock, id);
      run(`INSERT INTO stock_moves (product_id, delta, reason, user_id) VALUES (?, ?, 'Started counting stock', ?)`, id, p.stock ?? 0, user.id);
    }
  });
  const after = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, id)!;
  afterStockChange(before, after);
  return c.json(adminProduct(after));
});

/** Stock in/out: "add" (new delivery), "remove" (damaged, gift…), "set" (after a count). */
adminApi.post('/products/:id/stock', async (c) => {
  const id = c.req.param('id');
  const b = await body(c);
  const p = get<ProductRow>(`SELECT * FROM products WHERE id = ?`, id);
  if (!p) bad('Product not found.', 404);
  const qty = int(b.qty);
  if (qty === null || qty < 0 || qty > 100000) bad('Enter a number of bottles.');
  const mode = str(b.mode);
  const user = c.get('user');
  if (p.stock === null) {
    run(`UPDATE products SET stock = 0 WHERE id = ?`, id);
    p.stock = 0;
  }
  const delta = mode === 'add' ? qty : mode === 'remove' ? -qty : qty - p.stock;
  const reason = optStr(b.reason, 120) ?? (mode === 'add' ? 'New stock arrived' : mode === 'remove' ? 'Removed' : 'Stock count');
  tx(() => moveStock(id, delta, reason, null, user.id));
  return c.json(adminProduct(get<ProductRow>(`SELECT * FROM products WHERE id = ?`, id)!));
});

adminApi.post('/products/:id/photo', async (c) => {
  const id = c.req.param('id');
  if (!get(`SELECT 1 FROM products WHERE id = ?`, id)) bad('Product not found.', 404);
  const form = await c.req.formData().catch(() => bad('Upload failed. Please try again.'));
  const file = form.get('photo');
  if (!(file instanceof File) || file.size === 0) bad('Choose a photo to upload.');
  if (file.size > 12 * 1024 * 1024) bad('That photo is too large (over 12 MB).');
  const fit: Fit = form.get('fit') === 'fill' ? 'fill' : 'whole';
  const url = await saveProductPhoto(id, Buffer.from(await file.arrayBuffer()), fit);
  run(`UPDATE products SET img = ?, updated_at = datetime('now') WHERE id = ?`, url, id);
  return c.json({ img: url });
});

adminApi.post('/products/order', async (c) => {
  const b = await body(c);
  const ids = Array.isArray(b.ids) ? b.ids.map((x) => str(x, 80)) : [];
  tx(() => ids.forEach((id, i) => run(`UPDATE products SET sort = ? WHERE id = ?`, i, id)));
  return c.json({ ok: true });
});

/* ---------------- customers ---------------- */

adminApi.get('/customers', (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const digits = q.replace(/\D/g, '');
  const rows = all(
    `SELECT c.id, c.name, c.phone, c.marketing_opt_in marketingOptIn, c.created_at createdAt,
       COUNT(o.id) orders, COALESCE(SUM(CASE WHEN o.status = 'delivered' THEN o.total END), 0) spent, MAX(o.created_at) lastOrder
     FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status != 'draft'
     ${q ? `WHERE c.name LIKE ? ${digits.length >= 3 ? 'OR c.phone LIKE ?' : ''}` : ''}
     GROUP BY c.id ORDER BY lastOrder DESC LIMIT 300`,
    ...(q ? [`%${q}%`, ...(digits.length >= 3 ? [`%${digits}%`] : [])] : [])
  );
  return c.json(rows);
});

adminApi.get('/customers/:id', (c) => {
  const id = Number(c.req.param('id'));
  const cust = get(`SELECT id, name, phone, marketing_opt_in marketingOptIn, notes, created_at createdAt FROM customers WHERE id = ?`, id);
  if (!cust) bad('Customer not found.', 404);
  const orders = all<OrderRow & { items: string }>(
    `SELECT o.*, (SELECT group_concat(qty || ' × ' || name, ', ') FROM order_items WHERE order_id = o.id) items
     FROM orders o WHERE customer_id = ? AND status != 'draft' ORDER BY created_at DESC`,
    id
  );
  const favourites = all(
    `SELECT i.name, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.customer_id = ? AND o.status = 'delivered' GROUP BY i.product_id ORDER BY qty DESC LIMIT 5`,
    id
  );
  return c.json({
    ...cust,
    favourites,
    orders: orders.map((o) => ({ id: o.id, ref: o.ref, status: o.status, statusWords: STATUS_WORDS[o.status], total: o.total, items: o.items, createdAt: o.created_at })),
  });
});

adminApi.patch('/customers/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await body(c);
  if (!get(`SELECT 1 FROM customers WHERE id = ?`, id)) bad('Customer not found.', 404);
  if ('name' in b) run(`UPDATE customers SET name = ? WHERE id = ?`, optStr(b.name, 80), id);
  if ('notes' in b) run(`UPDATE customers SET notes = ? WHERE id = ?`, optStr(b.notes, 1000), id);
  if ('marketingOptIn' in b) run(`UPDATE customers SET marketing_opt_in = ? WHERE id = ?`, bool(b.marketingOptIn), id);
  return c.json({ ok: true });
});

/* ---------------- promo codes ---------------- */

adminApi.get('/promos', (c) =>
  c.json(
    all<Record<string, unknown> & { code: string }>(
      `SELECT p.*, (SELECT COALESCE(SUM(total), 0) FROM orders o WHERE o.promo_code = p.code AND o.status = 'delivered') sales
       FROM promo_codes p ORDER BY active DESC, created_at DESC`
    ).map((p) => ({ ...p, uses: promoUses(p.code), active: !!p.active }))
  )
);

function readPromo(b: Record<string, unknown>) {
  const kind = b.kind === 'fixed' ? 'fixed' : 'percent';
  const value = int(b.value);
  if (value === null || value <= 0 || (kind === 'percent' && value > 90)) bad(kind === 'percent' ? 'Enter a discount between 1% and 90%.' : 'Enter the discount in cedis.');
  const day = (v: unknown, end = false) => {
    const s = str(v, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s} ${end ? '23:59:59' : '00:00:00'}` : null;
  };
  return {
    kind,
    value,
    label: optStr(b.label, 80),
    max_uses: int(b.maxUses),
    min_total: int(b.minTotal),
    starts_at: day(b.startsOn),
    ends_at: day(b.endsOn, true),
    active: b.active === undefined ? true : bool(b.active),
  };
}

adminApi.post('/promos', async (c) => {
  const b = await body(c);
  const code = str(b.code, 20).toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) bad('Codes use 3–20 letters or numbers, e.g. AMA10.');
  if (get(`SELECT 1 FROM promo_codes WHERE code = ?`, code)) bad('That code already exists.', 409);
  const p = readPromo(b);
  run(
    `INSERT INTO promo_codes (code, kind, value, label, max_uses, min_total, starts_at, ends_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    code, p.kind, p.value, p.label, p.max_uses, p.min_total, p.starts_at, p.ends_at, p.active
  );
  return c.json({ ok: true });
});

adminApi.patch('/promos/:code', async (c) => {
  const code = c.req.param('code');
  if (!get(`SELECT 1 FROM promo_codes WHERE code = ?`, code)) bad('Code not found.', 404);
  const p = readPromo(await body(c));
  run(
    `UPDATE promo_codes SET kind=?, value=?, label=?, max_uses=?, min_total=?, starts_at=?, ends_at=?, active=? WHERE code=?`,
    p.kind, p.value, p.label, p.max_uses, p.min_total, p.starts_at, p.ends_at, p.active, code
  );
  return c.json({ ok: true });
});

/* ---------------- reports ---------------- */

adminApi.get('/reports', (c) => {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('from') ?? '') ? c.req.query('from')! : new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('to') ?? '') ? c.req.query('to')! : new Date().toISOString().slice(0, 10);
  const inRange = `date(o.delivered_at) BETWEEN ? AND ?`;
  const totals = get<{ orders: number; sales: number; discounts: number }>(
    `SELECT COUNT(*) orders, COALESCE(SUM(total), 0) sales, COALESCE(SUM(discount), 0) discounts FROM orders o WHERE status = 'delivered' AND ${inRange}`,
    from,
    to
  )!;
  const received = get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE status != 'draft' AND date(submitted_at) BETWEEN ? AND ?`, from, to)!.n;
  const cancelled = get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE status = 'cancelled' AND date(updated_at) BETWEEN ? AND ?`, from, to)!.n;
  const notSent = get<{ n: number }>(
    `SELECT COUNT(*) n FROM orders o WHERE status = 'draft' AND date(created_at) BETWEEN ? AND ?
     AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.phone = o.phone AND x.status != 'draft' AND x.created_at >= o.created_at)`,
    from,
    to
  )!.n;
  return c.json({
    from,
    to,
    ...totals,
    average: totals.orders ? Math.round(totals.sales / totals.orders) : 0,
    received,
    cancelled,
    notSent,
    byDay: all(`SELECT date(delivered_at) day, COUNT(*) orders, SUM(total) sales FROM orders o WHERE status = 'delivered' AND ${inRange} GROUP BY day ORDER BY day`, from, to),
    bestSellers: all(
      `SELECT i.name, SUM(i.qty) qty, SUM(COALESCE(i.unit_price, 0) * i.qty) sales FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.status = 'delivered' AND ${inRange} GROUP BY i.product_id ORDER BY qty DESC, sales DESC LIMIT 15`,
      from,
      to
    ),
    byZone: all<{ zone: string; orders: number; sales: number }>(
      `SELECT zone, COUNT(*) orders, SUM(total) sales FROM orders o WHERE status = 'delivered' AND ${inRange} GROUP BY zone ORDER BY sales DESC`,
      from,
      to
    ).map((r) => ({ ...r, zone: zoneLabel(r.zone) })),
    byPromo: all(
      `SELECT promo_code code, COUNT(*) orders, SUM(total) sales, SUM(discount) discounts FROM orders o
       WHERE status = 'delivered' AND promo_code IS NOT NULL AND ${inRange} GROUP BY promo_code ORDER BY sales DESC`,
      from,
      to
    ),
    riderCash: all(
      `SELECT u.name rider, COUNT(*) deliveries, SUM(MAX(o.total - o.amount_paid, 0)) expected, COALESCE(SUM(o.cash_collected), 0) collected
       FROM orders o JOIN users u ON u.id = o.rider_id WHERE status = 'delivered' AND ${inRange} GROUP BY u.id ORDER BY u.name`,
      from,
      to
    ),
    onlinePaid: get<{ n: number }>(
      `SELECT COALESCE(SUM(p.amount), 0) n FROM payments p WHERE p.status = 'success' AND date(p.updated_at) BETWEEN ? AND ?`,
      from,
      to
    )!.n,
  });
});

/* ---------------- texts (SMS) ---------------- */

adminApi.get('/messages', (c) =>
  c.json({
    messages: all(
      `SELECT m.id, m.channel, m.recipient, m.body, m.purpose, m.status, m.detail, m.created_at createdAt, o.ref orderRef, m.order_id orderId
       FROM messages m LEFT JOIN orders o ON o.id = m.order_id ORDER BY m.id DESC LIMIT 200`
    ),
    broadcasts: all(`SELECT b.id, b.body, b.recipients, b.created_at createdAt, u.name byName FROM broadcasts b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.id DESC LIMIT 20`),
    audience: get<{ n: number }>(`SELECT COUNT(*) n FROM customers WHERE marketing_opt_in = 1`)!.n,
    waitlist: all(
      `SELECT p.id productId, p.name, p.line, COUNT(*) waiting FROM waitlist w JOIN products p ON p.id = w.product_id
       WHERE w.notified_at IS NULL GROUP BY p.id ORDER BY waiting DESC`
    ),
    sms: integrations().sms,
  })
);

adminApi.post('/broadcasts', ownerOnly, async (c) => {
  const b = await body(c);
  const text = str(b.body, 400);
  if (text.length < 5) bad('Write the message first.');
  const s = getSettings();
  const full = `${text}\nTo stop these texts, message ${s.whatsappDisplay} on WhatsApp.`;
  const people = all<{ phone: string }>(`SELECT phone FROM customers WHERE marketing_opt_in = 1`);
  if (!people.length) bad('No customers have agreed to receive offers yet.');
  const id = Number(run(`INSERT INTO broadcasts (body, recipients, user_id) VALUES (?, ?, ?)`, full, people.length, c.get('user').id).lastInsertRowid);
  for (const p of people) queueSms(p.phone, full, { purpose: 'offer', broadcastId: id });
  return c.json({ sent: people.length });
});

adminApi.post('/messages/test', async (c) => {
  const b = await body(c);
  const phone = normalizePhone(str(b.phone, 30));
  if (!phone) bad('Enter a valid phone number.');
  queueSms(phone, str(b.body, 400) || 'Test message from your Elite Perfumery dashboard.', { purpose: 'test' });
  return c.json({ ok: true });
});

/* ---------------- settings ---------------- */

adminApi.get('/settings', (c) => c.json({ settings: getSettings(), integrations: integrations() }));

adminApi.put('/settings', ownerOnly, async (c) => {
  const b = (await body(c)) as Partial<ShopSettings>;
  const cur = getSettings();
  const zones = Array.isArray(b.zones)
    ? b.zones.map((z) => {
        const label = str(z.label, 60);
        if (!label) bad('Every delivery area needs a name.');
        const fee = z.fee === null || (z.fee as unknown) === '' ? null : int(z.fee);
        return { id: str(z.id, 40) || slug(label), label, areas: str(z.areas, 120), fee };
      })
    : cur.zones;
  if (!zones.length) bad('Keep at least one delivery area.');
  const alertPhones = Array.isArray(b.alertPhones) ? b.alertPhones.map((p) => normalizePhone(str(p, 30))).filter((p): p is string => !!p) : cur.alertPhones;
  const comboPrice = int(b.comboPrice) ?? cur.comboPrice;
  if (comboPrice <= 0) bad('Enter the combo price.');
  const wa = str(b.whatsappDisplay ?? cur.whatsappDisplay, 30);
  const waLocal = normalizePhone(wa);
  if (!waLocal) bad('Enter a valid WhatsApp number.');
  const next: ShopSettings = {
    ...cur,
    whatsappDisplay: wa,
    whatsappNumber: '233' + waLocal.slice(1),
    comboName: str(b.comboName ?? cur.comboName, 60) || cur.comboName,
    comboPrice,
    offerEndsAt: str(b.offerEndsAt ?? cur.offerEndsAt, 40),
    offerEndsLabel: str(b.offerEndsLabel ?? cur.offerEndsLabel, 80),
    zones,
    alertPhones,
    smsUpdates: b.smsUpdates === undefined ? cur.smsUpdates : bool(b.smsUpdates),
    payNowEnabled: b.payNowEnabled === undefined ? cur.payNowEnabled : bool(b.payNowEnabled),
    depositOutsideFixedZones: b.depositOutsideFixedZones === undefined ? cur.depositOutsideFixedZones : int(b.depositOutsideFixedZones),
    lowStockDefault: int(b.lowStockDefault) ?? cur.lowStockDefault,
  };
  saveSettings(next);
  // keep the combo product's price in step with the setting
  run(`UPDATE products SET price = ? WHERE id = ?`, next.comboPrice, COMBO_ID);
  return c.json({ settings: next, integrations: integrations() });
});

/* ---------------- team ---------------- */

adminApi.get('/team', ownerOnly, (c) => c.json(all(`SELECT id, name, phone, role, active, created_at createdAt FROM users ORDER BY active DESC, role, name`)));

const ROLES: Role[] = ['owner', 'staff', 'rider'];

adminApi.post('/team', ownerOnly, async (c) => {
  const b = await body(c);
  const name = str(b.name, 80);
  const phone = normalizePhone(str(b.phone, 30));
  const role = ROLES.includes(b.role as Role) ? (b.role as Role) : 'staff';
  const password = str(b.password, 200);
  if (!name) bad('Enter their name.');
  if (!phone) bad('Enter a valid phone number.');
  validatePassword(password);
  if (get(`SELECT 1 FROM users WHERE phone = ?`, phone)) bad('Someone with that phone number already has an account.', 409);
  run(`INSERT INTO users (name, phone, role, password_hash) VALUES (?, ?, ?, ?)`, name, phone, role, hashPassword(password));
  return c.json({ ok: true });
});

adminApi.patch('/team/:id', ownerOnly, async (c) => {
  const id = Number(c.req.param('id'));
  const b = await body(c);
  const me = c.get('user');
  const u = get<{ id: number; role: Role; active: number }>(`SELECT id, role, active FROM users WHERE id = ?`, id);
  if (!u) bad('Account not found.', 404);
  const owners = get<{ n: number }>(`SELECT COUNT(*) n FROM users WHERE role = 'owner' AND active = 1`)!.n;
  const losingOwner = u.role === 'owner' && ((b.role !== undefined && b.role !== 'owner') || (b.active !== undefined && !bool(b.active)));
  if (losingOwner && owners <= 1) bad('Keep at least one owner account.');
  if (id === me.id && b.active !== undefined && !bool(b.active)) bad('You can’t switch off your own account.');
  if ('name' in b) run(`UPDATE users SET name = ? WHERE id = ?`, str(b.name, 80) || bad('Enter their name.'), id);
  if ('role' in b && ROLES.includes(b.role as Role)) run(`UPDATE users SET role = ? WHERE id = ?`, b.role, id);
  if ('active' in b) {
    run(`UPDATE users SET active = ? WHERE id = ?`, bool(b.active), id);
    if (!bool(b.active)) run(`DELETE FROM sessions WHERE user_id = ?`, id);
  }
  if ('password' in b) {
    const pw = str(b.password, 200);
    validatePassword(pw);
    run(`UPDATE users SET password_hash = ? WHERE id = ?`, hashPassword(pw), id);
    if (id !== me.id) run(`DELETE FROM sessions WHERE user_id = ?`, id);
  }
  return c.json({ ok: true });
});
