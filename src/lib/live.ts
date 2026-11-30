/**
 * Live shop data from the backend (prices, stock, delivery fees), when it's switched on.
 *
 * Switched OFF (default): the site uses src/config.ts and src/shop/products.ts exactly as before,
 * and orders go straight to WhatsApp.
 * Switched ON (build with VITE_BACKEND=1): the same pages load live data after they appear,
 * every order is saved to the dashboard, and discount codes, offers sign-up, "tell me when it's
 * back" and pay-now become available. If the backend can't be reached, the site quietly
 * falls back to the built-in data and WhatsApp ordering keeps working.
 */
import { useSyncExternalStore } from 'react';
import { OFFER, ZONES } from '../config';
import { PRODUCTS, type Product } from '../shop/products';

const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;
export const BACKEND_ON = env.VITE_BACKEND === '1';
const BASE = `${env.VITE_BACKEND_URL ?? ''}/api/public`;

export interface LiveZone {
  id: string;
  label: string;
  areas: string;
  fee: number | null;
}

interface LiveState {
  products: Product[];
  zones: LiveZone[];
  comboPrice: number;
  payNow: boolean;
  depositOutsideFixedZones: number | null;
  loaded: boolean;
}

const initial: LiveState = {
  products: PRODUCTS,
  zones: ZONES,
  comboPrice: OFFER.unitPrice,
  payNow: false,
  depositOutsideFixedZones: null,
  loaded: false,
};
let state = initial;
const subs = new Set<() => void>();

export const live = () => state;
export function useLive() {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
    () => initial
  );
}

let started = false;
/** Loads live data once per page view (no-op when the backend is off). */
export function loadLive() {
  if (!BACKEND_ON || started || typeof window === 'undefined') return;
  started = true;
  void call<{
    products: Product[];
    settings: { zones: LiveZone[]; comboPrice: number; payNow: boolean; depositOutsideFixedZones: number | null };
  }>('GET', '/catalog').then((d) => {
    if (!d?.products?.length) return;
    state = {
      products: d.products,
      zones: d.settings.zones,
      comboPrice: d.settings.comboPrice,
      payNow: d.settings.payNow,
      depositOutsideFixedZones: d.settings.depositOutsideFixedZones,
      loaded: true,
    };
    subs.forEach((fn) => fn());
  });
}

/** Calls the backend; resolves to null (never throws) when it's off or unreachable. */
export async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, opts: { keepalive?: boolean; timeoutMs?: number } = {}): Promise<T | null> {
  if (!BACKEND_ON) return null;
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      keepalive: opts.keepalive,
      signal: opts.keepalive ? undefined : AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    if (!res.ok) return { error: (data as { error?: string } | null)?.error ?? 'Something went wrong.' } as T;
    return data;
  } catch {
    return null;
  }
}
