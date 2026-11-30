/**
 * On start: copies products from src/shop/products.ts that the database doesn't have yet
 * (all of them on the first run). Products already in the database are never changed here:
 * once a product exists, the dashboard is where it's edited. Hidden products stay hidden.
 */
import { PRODUCTS } from '../src/shop/products';
import { get, run, tx } from './db';
import { getSettings } from './settings';

export function seedIfEmpty() {
  const s = getSettings();
  const firstRun = get<{ n: number }>(`SELECT COUNT(*) n FROM products`)!.n === 0;
  const missing = PRODUCTS.filter((p) => !get(`SELECT 1 FROM products WHERE id = ?`, p.id));
  if (!missing.length) return false;
  // new products go to the top of the list on later runs
  let sort = firstRun ? 0 : get<{ s: number }>(`SELECT COALESCE(MIN(sort), 0) s FROM products`)!.s - missing.length;
  tx(() =>
    missing.forEach((p) =>
      run(
        `INSERT INTO products (id, name, line, category, for_who, vibe, size, price, compare_at, notes, description, img, badge, href, sold_out, low_stock_at, sort)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p.id,
        p.name,
        p.line,
        p.category,
        JSON.stringify(p.for),
        p.vibe,
        p.size,
        p.price,
        p.compareAt,
        p.notes,
        p.description,
        p.img,
        p.badge,
        p.href,
        p.soldOut ?? false,
        s.lowStockDefault,
        sort++
      )
    )
  );
  console.log(`Added ${missing.length} product(s) from src/shop/products.ts: ${missing.map((p) => p.id).join(', ')}`);
  return true;
}
