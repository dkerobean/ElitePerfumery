/** Shared building blocks for the dashboard: big, clear, thumb-friendly. */
import { useEffect, useState, type ReactNode } from 'react';

/* ---------------- navigation (hash based: #/orders/12) ---------------- */

export function useRoute() {
  const read = () => (window.location.hash.replace(/^#\/?/, '') || 'home').split('?')[0].split('/');
  const [parts, setParts] = useState<string[]>(read);
  useEffect(() => {
    const on = () => {
      setParts(read());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export const go = (path: string) => {
  window.location.hash = `#/${path.replace(/^\//, '')}`;
};
export const back = (fallback: string) => {
  if (window.history.length > 1 && document.referrer !== '' ) window.history.back();
  else go(fallback);
};

/* ---------------- formatting ---------------- */

export const money = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `GH₵${n.toLocaleString('en-GH')}`);

/** "2026-11-23 14:05:00" (UTC, which is Ghana time) -> Date */
export const parseDate = (s: string) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');

export function when(s: string | null | undefined) {
  if (!s) return '';
  const d = parseDate(s);
  const now = new Date();
  const time = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Accra' }).replace(' ', '').toLowerCase();
  const day = (x: Date) => x.toLocaleDateString('en-GB', { timeZone: 'Africa/Accra' });
  const yest = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(now)) return `Today, ${time}`;
  if (day(d) === day(yest)) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' })}, ${time}`;
}

export const phoneDisplay = (local: string) => (local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : local);
export const waNumber = (local: string) => '233' + local.replace(/^0/, '');

/* ---------------- icons ---------------- */

const icon = (d: ReactNode) =>
  function Icon({ size = 22 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {d}
      </svg>
    );
  };

export const I = {
  home: icon(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />),
  orders: icon(<><path d="M6 7h12l-1 13H7z" /><path d="M9 7V5a3 3 0 0 1 6 0v2" /></>),
  bottle: icon(<><rect x="8" y="2.5" width="8" height="4" rx="1" /><path d="M10 6.5v2M14 6.5v2" /><rect x="5" y="8.5" width="14" height="13" rx="3" /><path d="M8 14h8" /></>),
  people: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><circle cx="17" cy="9" r="2.6" /><path d="M16.5 14.6c2.6.2 4.4 1.9 5 5.4" /></>),
  more: icon(<><path d="M4 6h16M4 12h16M4 18h16" /></>),
  phone: icon(<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" />),
  map: icon(<><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>),
  plus: icon(<path d="M12 5v14M5 12h14" />),
  minus: icon(<path d="M5 12h14" />),
  check: icon(<path d="M5 12.5l4.5 4.5L19 7.5" />),
  back: icon(<path d="M15 5l-7 7 7 7" />),
  next: icon(<path d="M9 5l7 7-7 7" />),
  search: icon(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>),
  alert: icon(<><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4.5M12 17.5v.01" /></>),
  truck: icon(<><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>),
  chart: icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  tag: icon(<><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.3" /></>),
  message: icon(<path d="M4 5h16v11H9l-5 4z" />),
  team: icon(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-3.8 3.8-5.5 7-5.5s6 1.7 7 5.5" /></>),
  settings: icon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  logout: icon(<><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></>),
  camera: icon(<><path d="M4 7h3l2-2.5h6L17 7h3v12H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  box: icon(<><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5L12 12l9-4.5M12 12v9" /></>),
  clock: icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
  wa: function WA({ size = 22 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.48-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.94L.06 24l6.31-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.49-8.41" />
      </svg>
    );
  },
};

/* ---------------- layout pieces ---------------- */

export function Screen({ title, backTo, action, children }: { title: string; backTo?: string; action?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Elite Perfumery`;
  }, [title]);
  return (
    <section className="screen">
      <header className="screen-head">
        {backTo !== undefined && (
          <button type="button" className="icon-btn" onClick={() => go(backTo)} aria-label="Go back">
            <I.back />
          </button>
        )}
        <h1>{title}</h1>
        {action && <div className="screen-action">{action}</div>}
      </header>
      <div className="screen-body">{children}</div>
    </section>
  );
}

export function Card({ title, hint, children, tone }: { title?: ReactNode; hint?: ReactNode; children: ReactNode; tone?: 'warn' | 'good' | 'plain' }) {
  return (
    <div className={`card ${tone ? `card-${tone}` : ''}`}>
      {title && <h2 className="card-title">{title}</h2>}
      {hint && <p className="hint">{hint}</p>}
      {children}
    </div>
  );
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'wa';
  type?: 'button' | 'submit';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  block?: boolean;
};

export function Btn({ children, onClick, kind = 'primary', type = 'button', disabled, busy, small, block }: BtnProps) {
  return (
    <button
      type={type}
      className={`btn btn-${kind} ${small ? 'btn-sm' : ''} ${block ? 'btn-block' : ''}`}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? 'Please wait…' : children}
    </button>
  );
}

export function LinkBtn({ href, children, kind = 'secondary', small }: { href: string; children: ReactNode; kind?: BtnProps['kind']; small?: boolean }) {
  const external = /^https?:/.test(href);
  return (
    <a className={`btn btn-${kind} ${small ? 'btn-sm' : ''}`} href={href} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>
      {children}
    </a>
  );
}

/** Call + WhatsApp buttons for a customer or rider. */
export function Contact({ phone, small }: { phone: string; small?: boolean }) {
  return (
    <div className="row-btns">
      <LinkBtn href={`tel:${phone}`} small={small}>
        <I.phone size={18} /> Call
      </LinkBtn>
      <LinkBtn href={`https://wa.me/${waNumber(phone)}`} kind="wa" small={small}>
        <I.wa size={18} /> WhatsApp
      </LinkBtn>
    </div>
  );
}

export function Field({ label, hint, children, id }: { label: string; hint?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function MoneyInput({ id, value, onChange, placeholder, allowEmpty }: { id?: string; value: number | null; onChange: (v: number | null) => void; placeholder?: string; allowEmpty?: boolean }) {
  return (
    <div className="money-input">
      <span>GH₵</span>
      <input
        id={id}
        inputMode="numeric"
        pattern="[0-9]*"
        value={value ?? ''}
        placeholder={placeholder ?? '0'}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '');
          onChange(digits === '' ? (allowEmpty ? null : 0) : Number(digits));
        }}
      />
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span className="toggle-text">
        <span className="field-label">{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" aria-hidden="true" />
    </label>
  );
}

export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="choices" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.id} role="radio" aria-checked={value === o.id} className={`choice ${value === o.id ? 'is-on' : ''}`} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function MultiChoice<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; label: string }) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button type="button" key={o.id} aria-pressed={on} className={`choice ${on ? 'is-on' : ''}`} onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}>
            {on && <I.check size={16} />} {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A panel that slides up from the bottom on phones (a centred box on computers). */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('is-locked');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('is-locked');
    };
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Pill({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'new' | 'warn' | 'good' | 'bad' | 'info' | 'muted' }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export const STATUS_TONE: Record<string, 'new' | 'info' | 'warn' | 'good' | 'bad' | 'muted'> = {
  draft: 'muted',
  new: 'new',
  confirmed: 'info',
  out_for_delivery: 'warn',
  delivered: 'good',
  cancelled: 'bad',
};

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p className="hint">{children}</p>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> Loading…
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <p>{message}</p>
      {onRetry && (
        <Btn kind="secondary" small onClick={onRetry}>
          Try again
        </Btn>
      )}
    </div>
  );
}

/* ---------------- toast ---------------- */

export function toast(message: string, tone: 'good' | 'bad' = 'good') {
  window.dispatchEvent(new CustomEvent('ep:toast', { detail: { message, tone } }));
}

export function Toaster() {
  const [t, setT] = useState<{ message: string; tone: string; id: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { message: string; tone: string };
      setT({ ...d, id: Date.now() });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setT(null), d.tone === 'bad' ? 6000 : 3000);
    };
    window.addEventListener('ep:toast', on);
    return () => window.removeEventListener('ep:toast', on);
  }, []);
  return (
    <div className={`toast ${t ? 'is-shown' : ''} ${t?.tone === 'bad' ? 'toast-bad' : ''}`} role="status" aria-live="polite">
      {t?.message}
    </div>
  );
}

/** Runs an action, shows a toast for success or the error message, and reports busy state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast(ok);
      return r;
    } catch (e) {
      toast((e as Error).message, 'bad');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
