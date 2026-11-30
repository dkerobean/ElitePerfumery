/** Talking to the backend (server/). Every error comes back as a plain sentence to show the user. */
import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET');
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'x-ep-admin': '1',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError('No internet connection. Check your data or Wi-Fi and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('ep:signed-out'));
    throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status);
  }
  return data as T;
}

/** Loads data for a screen; refreshes when the app comes back to the front and every `everyMs`. */
export function useLoad<T>(path: string | null, everyMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    const p = pathRef.current;
    if (!p) return;
    try {
      const d = await api<T>(p);
      if (pathRef.current === p) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (pathRef.current === p) setError((e as Error).message);
    } finally {
      if (pathRef.current === p) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    setData(null);
    void reload();
  }, [path, reload]);

  useEffect(() => {
    const onFocus = () => document.visibilityState === 'visible' && void reload();
    document.addEventListener('visibilitychange', onFocus);
    const id = everyMs ? window.setInterval(() => document.visibilityState === 'visible' && void reload(), everyMs) : 0;
    return () => {
      document.removeEventListener('visibilitychange', onFocus);
      if (id) window.clearInterval(id);
    };
  }, [reload, everyMs]);

  return { data, error, loading, reload, setData };
}

/* ---------------- types shared by the screens ---------------- */

export type Status = 'draft' | 'new' | 'confirmed' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type Role = 'owner' | 'staff' | 'rider';

export interface Me {
  id: number;
  name: string;
  phone: string;
  role: Role;
}

export interface Integrations {
  sms: boolean;
  smsSender: string;
  paystack: boolean;
  paystackMode: 'live' | 'test';
  meta: boolean;
}

export interface OrderListItem {
  id: number;
  ref: string;
  status: Status;
  statusWords: string;
  source: 'combo' | 'shop';
  name: string | null;
  phone: string;
  area: string;
  zone: string;
  total: number;
  due: number;
  feeKnown: boolean;
  paymentStatus: 'unpaid' | 'pending' | 'part_paid' | 'paid' | 'refunded';
  riderName: string | null;
  items: string | null;
  createdAt: string;
  submittedAt: string | null;
  orderedLater: boolean;
}

export interface OrderDetail extends Omit<OrderListItem, 'items'> {
  zoneId: string;
  itemsTotal: number;
  hasUnpriced: boolean;
  deliveryFee: number | null;
  discount: number;
  promoCode: string | null;
  amountPaid: number;
  paymentMethod: 'cod' | 'online';
  cashCollected: number | null;
  staffNotes: string | null;
  deliveredAt: string | null;
  rider: { id: number; name: string; phone: string } | null;
  customerId: number | null;
  marketingOptIn: boolean;
  next: Status[];
  items: { productId: string; name: string; unitPrice: number | null; qty: number }[];
  events: { kind: string; note: string | null; at: string; byName: string | null }[];
  payments: { reference: string; amount: number; status: string; channel: string | null; createdAt: string }[];
  messages: { body: string; status: string; detail: string | null; purpose: string; createdAt: string }[];
  customerOrders: number;
}

export interface AdminProduct {
  id: string;
  name: string;
  line: string | null;
  category: 'perfume' | 'inspired' | 'body' | 'sets';
  for: string[];
  vibe: 'fresh' | 'sweet' | 'woody' | null;
  size: string | null;
  price: number | null;
  compareAt: number | null;
  notes: string | null;
  description: string | null;
  img: string | null;
  badge: string | null;
  href: string | null;
  stock: number | null;
  lowStockAt: number;
  soldOutSwitch: boolean;
  soldOut: boolean;
  active: boolean;
  sort: number;
  waiting: number;
}

export interface Zone {
  id: string;
  label: string;
  areas: string;
  fee: number | null;
}

export interface ShopSettings {
  whatsappNumber: string;
  whatsappDisplay: string;
  comboName: string;
  comboPrice: number;
  offerEndsAt: string;
  offerEndsLabel: string;
  zones: Zone[];
  alertPhones: string[];
  smsUpdates: boolean;
  payNowEnabled: boolean;
  depositOutsideFixedZones: number | null;
  lowStockDefault: number;
}
