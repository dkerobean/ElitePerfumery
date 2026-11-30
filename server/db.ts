/**
 * The shop's database: one SQLite file (server/data/shop.db by default, or $DATA_DIR/shop.db).
 * Uses Node's built-in SQLite, so there's no database server to run or pay for.
 * Back up by copying the data folder.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = resolve(process.env.DATA_DIR ?? resolve(import.meta.dirname, 'data'));
export const UPLOAD_DIR = resolve(DATA_DIR, 'uploads');
mkdirSync(resolve(UPLOAD_DIR, 'products'), { recursive: true });

export const db = new DatabaseSync(resolve(DATA_DIR, 'shop.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff', 'rider')),
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  line TEXT,
  category TEXT NOT NULL CHECK (category IN ('perfume', 'inspired', 'body', 'sets')),
  for_who TEXT NOT NULL DEFAULT '["unisex"]',
  vibe TEXT CHECK (vibe IS NULL OR vibe IN ('fresh', 'sweet', 'woody')),
  size TEXT,
  price INTEGER,
  compare_at INTEGER,
  notes TEXT,
  description TEXT,
  img TEXT,
  badge TEXT,
  href TEXT,
  stock INTEGER,                       -- NULL = not counted
  low_stock_at INTEGER NOT NULL DEFAULT 2,
  sold_out INTEGER NOT NULL DEFAULT 0, -- manual switch, on top of stock reaching 0
  active INTEGER NOT NULL DEFAULT 1,   -- 0 = hidden from the shop
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  order_id INTEGER,
  user_id INTEGER,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  name TEXT,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  token TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('combo', 'shop')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'new', 'confirmed', 'out_for_delivery', 'delivered', 'cancelled')),
  customer_id INTEGER REFERENCES customers(id),
  name TEXT,
  phone TEXT NOT NULL,
  zone TEXT NOT NULL,
  area TEXT NOT NULL,
  items_total INTEGER NOT NULL,
  has_unpriced INTEGER NOT NULL DEFAULT 0,
  delivery_fee INTEGER,               -- NULL = to be agreed on WhatsApp
  discount INTEGER NOT NULL DEFAULT 0,
  promo_code TEXT,
  total INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'online')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending', 'part_paid', 'paid', 'refunded')),
  amount_paid INTEGER NOT NULL DEFAULT 0,
  rider_id INTEGER REFERENCES users(id),
  cash_collected INTEGER,
  stock_applied INTEGER NOT NULL DEFAULT 0,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  staff_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  submitted_at TEXT,
  delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS orders_rider ON orders(rider_id, status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_price INTEGER,
  qty INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id INTEGER,
  kind TEXT NOT NULL,
  note TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
  channel TEXT,
  raw TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
  value INTEGER NOT NULL,
  label TEXT,
  max_uses INTEGER,
  min_total INTEGER,
  starts_at TEXT,
  ends_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  notified_at TEXT,
  UNIQUE (product_id, phone)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('sms', 'meta')),
  recipient TEXT NOT NULL,
  body TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
  detail TEXT,
  order_id INTEGER,
  broadcast_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS messages_created ON messages(created_at);

CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY,
  body TEXT NOT NULL,
  recipients INTEGER NOT NULL,
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

type Param = string | number | bigint | null | Uint8Array;
/** SQLite only takes strings, numbers and null: turn undefined into null and booleans into 1/0. */
const clean = (args: unknown[]): Param[] =>
  args.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v as Param)));

export const all = <T = Record<string, unknown>>(sql: string, ...args: unknown[]) =>
  db.prepare(sql).all(...clean(args)) as T[];
export const get = <T = Record<string, unknown>>(sql: string, ...args: unknown[]) =>
  db.prepare(sql).get(...clean(args)) as T | undefined;
export const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...clean(args));

/** Runs fn inside one transaction; any throw rolls everything back. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
