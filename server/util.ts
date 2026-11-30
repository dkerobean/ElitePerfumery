import { HTTPException } from 'hono/http-exception';
import { formatPhone, normalizePhone } from '../src/lib/order';

export { normalizePhone };
/** 0241234567 -> "024 123 4567" */
export const formatLocal = (local: string) => formatPhone(local);

/** Throws a 400 with a message the dashboard shows as-is. */
export function bad(message: string, status: 400 | 401 | 403 | 404 | 409 | 422 | 429 = 400): never {
  throw new HTTPException(status, { message });
}

export const money = (n: number) => `GH₵${n.toLocaleString('en-GH')}`;

/** 0241234567 -> 233241234567 (for SMS providers and wa.me links). */
export const intlPhone = (local: string) => '233' + local.replace(/^0/, '');

export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const optStr = (v: unknown, max = 500) => {
  const s = str(v, max);
  return s ? s : null;
};
export const int = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};
export const bool = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';

/** Simple fixed-window rate limit per key (IP + route), kept in memory. */
const hits = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return;
  }
  if (++h.n > max) bad('Too many requests. Please wait a minute and try again.', 429);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (h.reset < now) hits.delete(k);
}, 60_000).unref();

/** Short human reference, e.g. EP-4821. Grows to 5 digits if the 4-digit space gets crowded. */
export function makeRef(taken: (ref: string) => boolean) {
  for (let digits = 4; digits <= 7; digits++) {
    for (let i = 0; i < 20; i++) {
      const lo = 10 ** (digits - 1);
      const ref = `EP-${Math.floor(lo + Math.random() * 9 * lo)}`;
      if (!taken(ref)) return ref;
    }
  }
  throw new Error('Could not create an order reference');
}

export const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
