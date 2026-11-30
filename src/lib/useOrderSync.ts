/**
 * Keeps the order in the dashboard in step with the checkout form (backend switched on only).
 *  - once the delivery details are valid, the order is saved as "not sent yet";
 *  - tapping Send on WhatsApp marks it as sent (the request survives the jump to WhatsApp);
 *  - Pay now saves, sends and opens Paystack.
 * Off, or if the backend is unreachable, nothing here blocks ordering on WhatsApp.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BACKEND_ON, call } from './live';
import { makeRef } from './order';

export interface OrderPayload {
  source: 'combo' | 'shop';
  items: { productId: string; qty: number }[];
  zone: string | null;
  area: string;
  phone: string;
  name: string;
  marketingOptIn?: boolean;
  promoCode?: string | null;
}

const newToken = () => {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const PAY_KEY = 'ep-pay';

export function useOrderSync(payload: OrderPayload | null) {
  const [ref, setRef] = useState('');
  const token = useRef('');
  const latest = useRef(payload);
  latest.current = payload;

  // ref + token are made after the page loads, so the pre-rendered HTML stays identical
  useEffect(() => {
    setRef(makeRef());
    token.current = newToken();
  }, []);

  const key = payload ? JSON.stringify(payload) : '';
  useEffect(() => {
    if (!BACKEND_ON || !key || !ref) return;
    const t = window.setTimeout(async () => {
      const r = await call<{ ref?: string }>('POST', '/orders', { ...latest.current, ref, token: token.current });
      if (r?.ref && r.ref !== ref) setRef(r.ref);
    }, 900);
    return () => window.clearTimeout(t);
  }, [key, ref]);

  /** Fire-and-forget: call from the Send on WhatsApp click. */
  const submit = useCallback(() => {
    if (!BACKEND_ON || !latest.current) return;
    void call('POST', '/orders', { ...latest.current, ref, token: token.current, submit: true }, { keepalive: true });
  }, [ref]);

  /** Saves the order, then sends the customer to Paystack. Returns an error message if it can't. */
  const payNow = useCallback(async (): Promise<string | null> => {
    if (!latest.current) return 'Please fill in your delivery details first.';
    const saved = await call<{ ref?: string; error?: string }>('POST', '/orders', { ...latest.current, ref, token: token.current, submit: true }, { timeoutMs: 12000 });
    if (!saved?.ref) return saved?.error ?? 'We couldn’t start the payment. Please try again or pay on delivery.';
    const pay = await call<{ url?: string; error?: string }>('POST', `/orders/${saved.ref}/pay`, { token: token.current }, { timeoutMs: 20000 });
    if (!pay?.url) return pay?.error ?? 'We couldn’t start the payment. Please try again or pay on delivery.';
    try {
      sessionStorage.setItem(PAY_KEY, JSON.stringify({ ref: saved.ref, token: token.current }));
    } catch {
      /* private mode: the return page then shows a generic message */
    }
    window.location.href = pay.url;
    return null;
  }, [ref]);

  /** Start a fresh order (after one was sent). */
  const reset = useCallback(() => {
    setRef(makeRef());
    token.current = newToken();
  }, []);

  return { ref, submit, payNow, reset };
}

/** After Paystack sends the customer back (?paid=EP-1234): check the payment with the backend. */
export function usePaymentReturn() {
  const [result, setResult] = useState<null | { ok: boolean; ref: string; message: string }>(null);
  useEffect(() => {
    const paid = new URLSearchParams(window.location.search).get('paid');
    if (!paid || !BACKEND_ON) return;
    let saved: { ref: string; token: string } | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(PAY_KEY) ?? 'null');
    } catch {
      saved = null;
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (!saved || saved.ref !== paid) {
      setResult({ ok: true, ref: paid, message: `Thank you! We’ll confirm order ${paid} on WhatsApp shortly.` });
      return;
    }
    void call<{ paymentStatus?: string; due?: number }>('GET', `/orders/${encodeURIComponent(saved.ref)}/status?token=${encodeURIComponent(saved.token)}`, undefined, {
      timeoutMs: 20000,
    }).then((s) => {
      const ok = s?.paymentStatus === 'paid' || s?.paymentStatus === 'part_paid';
      setResult({
        ok,
        ref: paid,
        message: ok
          ? `Payment received for order ${paid}. Thank you! We’ll text you when it’s on the way.`
          : `We haven’t received the payment for order ${paid} yet. If money left your account, message us on WhatsApp with your order number.`,
      });
      try {
        sessionStorage.removeItem(PAY_KEY);
      } catch {
        /* ignore */
      }
    });
  }, []);
  return [result, () => setResult(null)] as const;
}
