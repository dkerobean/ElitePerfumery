/** Checkout extras that only appear when the backend is switched on (see src/lib/live.ts). */
import { useState } from 'react';
import { money } from '../config';
import { BACKEND_ON, call, useLive } from '../lib/live';
import type { Promo } from '../lib/order';
import type { OrderPayload } from '../lib/useOrderSync';

export function OffersOptIn({ checked, onChange, idp = 'f' }: { checked: boolean; onChange: (v: boolean) => void; idp?: string }) {
  if (!BACKEND_ON) return null;
  return (
    <label className="optin" htmlFor={`${idp}-optin`}>
      <input id={`${idp}-optin`} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>Text me about new arrivals and offers. You can stop any time.</span>
    </label>
  );
}

export function PromoField({ promo, onChange, quote }: { promo: Promo | null; onChange: (p: Promo | null) => void; quote: Omit<OrderPayload, 'area' | 'phone' | 'name'> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!BACKEND_ON) return null;

  if (promo)
    return (
      <p className="promo-ok">
        Code <strong>{promo.code}</strong>: {money(promo.discount)} off
        <button type="button" className="btn-text dark" onClick={() => onChange(null)}>
          Remove
        </button>
      </p>
    );
  if (!open)
    return (
      <button type="button" className="btn-text dark promo-open" onClick={() => setOpen(true)}>
        Have a discount code?
      </button>
    );

  const apply = async () => {
    setBusy(true);
    setError('');
    const r = await call<{ code?: string; discount?: number; error?: string }>('POST', '/promo', { ...quote, zone: quote.zone ?? undefined, code });
    setBusy(false);
    if (r?.code && typeof r.discount === 'number') onChange({ code: r.code, discount: r.discount });
    else setError(r?.error ?? 'We couldn’t check that code. Please try again.');
  };

  return (
    <div className="promo-field">
      <label className="field" htmlFor="promo-code">
        <span className="field-lbl">Discount code</span>
        <span className="promo-row">
          <input id="promo-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" placeholder="e.g. AMA10" />
          <button type="button" className="btn btn-dark" disabled={!code.trim() || busy} onClick={apply}>
            {busy ? '…' : 'Apply'}
          </button>
        </span>
        {error && <span className="field-err">{error}</span>}
      </label>
    </div>
  );
}

export function PayNowButton({ onPay, ready, onNotReady }: { onPay: () => Promise<string | null>; ready: boolean; onNotReady: () => void }) {
  const { payNow, depositOutsideFixedZones } = useLive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!BACKEND_ON || !payNow) return null;
  return (
    <>
      <button
        type="button"
        className="btn btn-dark btn-lg btn-block"
        disabled={busy}
        onClick={async () => {
          if (!ready) return onNotReady();
          setBusy(true);
          setError('');
          const err = await onPay();
          setBusy(false);
          if (err) setError(err);
        }}
      >
        {busy ? 'Opening payment…' : 'Pay now with Mobile Money or card'}
      </button>
      {depositOutsideFixedZones ? <p className="b-assure">Outside our delivery areas we ask for a {money(depositOutsideFixedZones)} deposit online.</p> : null}
      {error && (
        <p className="b-assure field-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function PaidBanner({ result, onClose }: { result: { ok: boolean; message: string } | null; onClose: () => void }) {
  if (!result) return null;
  return (
    <div className={`paid-banner ${result.ok ? '' : 'is-bad'}`} role="status">
      <p>{result.message}</p>
      <button type="button" onClick={onClose} aria-label="Close">
        ×
      </button>
    </div>
  );
}

export function NotifyWhenBack({ productId }: { productId: string }) {
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle');
  if (!BACKEND_ON) return null;
  if (state === 'done') return <p className="b-assure">Done. We’ll text you when it’s back in stock.</p>;
  return (
    <div className="notify-back">
      <label className="field" htmlFor="notify-phone">
        <span className="field-lbl">Text me when it’s back</span>
        <span className="promo-row">
          <input id="notify-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button
            type="button"
            className="btn btn-dark"
            disabled={phone.replace(/\D/g, '').length < 9 || state === 'busy'}
            onClick={async () => {
              setState('busy');
              const r = await call<{ ok?: boolean; error?: string }>('POST', '/waitlist', { productId, phone });
              setState(r?.ok ? 'done' : (r?.error ?? 'We couldn’t save that. Please try again.'));
            }}
          >
            Notify me
          </button>
        </span>
        {state !== 'idle' && state !== 'busy' && <span className="field-err">{state}</span>}
      </label>
    </div>
  );
}
