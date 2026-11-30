import { useEffect, useMemo, useRef, useState } from 'react';
import { api, useLoad, type AdminProduct } from '../api';
import {
  Btn,
  Card,
  Choice,
  Empty,
  ErrorBox,
  Field,
  I,
  Loading,
  MoneyInput,
  MultiChoice,
  Pill,
  Screen,
  Sheet,
  Toggle,
  go,
  money,
  toast,
  useAction,
  when,
} from '../ui';

type Filter = 'all' | 'low' | 'out' | 'hidden';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'low', label: 'Running low' },
  { id: 'out', label: 'Sold out' },
  { id: 'hidden', label: 'Hidden' },
];

const imgSmall = (src: string | null) => (src && src.endsWith('.webp') ? src.replace(/\.webp$/, '-240.webp') : src);

function StockPill({ p }: { p: AdminProduct }) {
  if (!p.active) return <Pill tone="muted">Hidden</Pill>;
  if (p.soldOut) return <Pill tone="bad">Sold out</Pill>;
  if (p.stock === null) return <Pill tone="plain">Not counted</Pill>;
  if (p.stock <= p.lowStockAt) return <Pill tone="warn">{p.stock} left</Pill>;
  return <Pill tone="good">{p.stock} in stock</Pill>;
}

export function Products() {
  const initial = (window.location.hash.split('?')[1] as Filter) || 'all';
  const [filter, setFilter] = useState<Filter>(FILTERS.some((f) => f.id === initial) ? initial : 'all');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useLoad<AdminProduct[]>('/admin/products');

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((p) => {
      if (term && !`${p.line ?? ''} ${p.name}`.toLowerCase().includes(term)) return false;
      if (filter === 'low') return p.active && p.stock !== null && p.stock <= p.lowStockAt;
      if (filter === 'out') return p.active && p.soldOut;
      if (filter === 'hidden') return !p.active;
      return true;
    });
  }, [data, q, filter]);

  return (
    <Screen
      title="Products"
      action={
        <Btn small onClick={() => go('products/new')}>
          <I.plus size={18} /> Add
        </Btn>
      }
    >
      <div className="search">
        <I.search />
        <input type="search" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
      </div>
      <div className="tabs" role="tablist" aria-label="Filter products">
        {FILTERS.map((f) => (
          <button key={f.id} role="tab" aria-selected={filter === f.id} className={`tab ${filter === f.id ? 'is-on' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && list.length === 0 && <Empty title="No products here." >{filter === 'low' ? 'Only products whose stock you count can run low.' : undefined}</Empty>}
      <ul className="list">
        {list.map((p) => (
          <li key={p.id}>
            <a href={`#/products/${p.id}`} className="list-item">
              <span className="thumb">{p.img ? <img src={imgSmall(p.img)!} alt="" loading="lazy" width={56} height={56} /> : <I.bottle />}</span>
              <span className="li-main">
                <span className="li-top">
                  <strong>{p.name}</strong>
                  <span className="li-money">{p.price === null ? 'No price' : money(p.price)}</span>
                </span>
                {p.line && <span className="li-sub">{p.line}</span>}
                <span className="li-tags">
                  <StockPill p={p} />
                  {p.badge && <Pill tone="plain">{p.badge}</Pill>}
                  {p.waiting > 0 && <Pill tone="info">{p.waiting} waiting</Pill>}
                </span>
              </span>
              <I.next />
            </a>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

/* ---------------- add / edit ---------------- */

const CATEGORY = [
  { id: 'perfume', label: 'Perfume' },
  { id: 'inspired', label: 'Inspired-by scent' },
  { id: 'sets', label: 'Gift set' },
  { id: 'body', label: 'Body care' },
] as const;
const FOR = [
  { id: 'him', label: 'Him' },
  { id: 'her', label: 'Her' },
  { id: 'unisex', label: 'Anyone' },
] as const;
const VIBE = [
  { id: 'fresh', label: 'Fresh' },
  { id: 'sweet', label: 'Sweet' },
  { id: 'woody', label: 'Woody & strong' },
  { id: 'none', label: 'Not sure' },
] as const;
const LABELS = ['', 'New', 'Bestseller', 'Limited', 'Extrait'];

interface Form {
  name: string;
  line: string;
  category: AdminProduct['category'];
  for: string[];
  vibe: string;
  size: string;
  price: number | null;
  notes: string;
  description: string;
  badge: string;
  countStock: boolean;
  stock: number | null;
  lowStockAt: number | null;
  soldOutSwitch: boolean;
  active: boolean;
}

const toForm = (p?: AdminProduct): Form => ({
  name: p?.name ?? '',
  line: p?.line ?? '',
  category: p?.category ?? 'perfume',
  for: p?.for ?? ['unisex'],
  vibe: p?.vibe ?? 'none',
  size: p?.size ?? '',
  price: p?.price ?? null,
  notes: p?.notes ?? '',
  description: p?.description ?? '',
  badge: p?.badge ?? (p ? '' : 'New'),
  countStock: p ? p.stock !== null : true,
  stock: p?.stock ?? 0,
  lowStockAt: p?.lowStockAt ?? 2,
  soldOutSwitch: p?.soldOutSwitch ?? false,
  active: p?.active ?? true,
});

type Detail = AdminProduct & { moves: { delta: number; reason: string; at: string; byName: string | null }[]; sold: number };

export function ProductPage({ id }: { id: string }) {
  const isNew = id === 'new';
  const { data, error, loading, reload, setData } = useLoad<Detail>(isNew ? null : `/admin/products/${encodeURIComponent(id)}`);
  const [f, setF] = useState<Form>(toForm());
  const [dirty, setDirty] = useState(false);
  const [stockSheet, setStockSheet] = useState<null | 'add' | 'remove' | 'set'>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (data) {
      setF(toForm(data));
      setDirty(false);
    }
  }, [data]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };

  const save = () =>
    run(async () => {
      if (!f.name.trim()) throw new Error('Give the product a name.');
      const body = { ...f, vibe: f.vibe === 'none' ? null : f.vibe };
      if (isNew) {
        const p = await api<AdminProduct>('/admin/products', { body });
        toast('Product added. Now add a photo.');
        go(`products/${p.id}`);
      } else {
        await api(`/admin/products/${encodeURIComponent(id)}`, { method: 'PATCH', body });
        setDirty(false);
        void reload();
        toast('Saved. The website updates within a minute.');
      }
    });

  if (!isNew && loading && !data) return <Screen title="Product" backTo="products"><Loading /></Screen>;
  if (!isNew && error && !data) return <Screen title="Product" backTo="products"><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (data?.href) {
    return (
      <Screen title={data.name} backTo="products">
        <Card hint="This is the Black Friday combo. Change its price and end date under More → Shop settings.">
          <StockCard p={data} onOpen={setStockSheet} />
        </Card>
        {stockSheet && <StockSheet p={data} mode={stockSheet} onClose={() => setStockSheet(null)} onDone={(p) => setData({ ...data, ...p })} />}
      </Screen>
    );
  }

  return (
    <Screen title={isNew ? 'Add a product' : f.name || 'Product'} backTo="products">
      {!isNew && data && <StockCard p={data} onOpen={setStockSheet} />}

      {!isNew && data && <PhotoCard p={data} onDone={(img) => setData({ ...data, img })} />}

      <Card title="Details">
        <Field label="Name" id="p-name" hint="As customers know it, e.g. Khamrah or Club de Nuit Intense.">
          <input id="p-name" value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Brand" id="p-line" hint="e.g. Lattafa, Armaf. Leave empty if unknown.">
          <input id="p-line" value={f.line} onChange={(e) => set('line', e.target.value)} />
        </Field>
        <Field label="Price" id="p-price" hint="Leave empty to show “Price on WhatsApp”.">
          <MoneyInput id="p-price" value={f.price} onChange={(v) => set('price', v)} allowEmpty />
        </Field>
        <Field label="Size" id="p-size" hint="e.g. 100ml · Eau de parfum">
          <input id="p-size" value={f.size} onChange={(e) => set('size', e.target.value)} />
        </Field>
        <div className="field">
          <span className="field-label">Who is it for?</span>
          <MultiChoice label="Who is it for" options={[...FOR]} value={f.for} onChange={(v) => set('for', v.length ? v : ['unisex'])} />
        </div>
        <div className="field">
          <span className="field-label">What kind of scent?</span>
          <Choice label="Scent type" options={[...VIBE]} value={f.vibe} onChange={(v) => set('vibe', v)} />
          <span className="hint">Used by the Fresh / Sweet / Woody filters on the website.</span>
        </div>
        <div className="field">
          <span className="field-label">Section on the website</span>
          <Choice label="Section" options={[...CATEGORY]} value={f.category} onChange={(v) => set('category', v)} />
        </div>
        <div className="field">
          <span className="field-label">Label on the photo</span>
          <Choice label="Label" options={LABELS.map((l) => ({ id: l, label: l || 'None' }))} value={f.badge} onChange={(v) => set('badge', v)} />
        </div>
        <Field label="Short line under the name (optional)" id="p-notes" hint="e.g. Vanilla · Oud · Amber">
          <input id="p-notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        <Field label="Description (optional)" id="p-desc">
          <textarea id="p-desc" rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </Card>

      <Card title="On the website">
        <Toggle label="Show on the website" hint="Switch off to hide it without deleting it." checked={f.active} onChange={(v) => set('active', v)} />
        <Toggle label="Mark as sold out" hint="Customers still see it, greyed out, and can ask to be told when it’s back." checked={f.soldOutSwitch} onChange={(v) => set('soldOutSwitch', v)} />
        <Toggle label="Count stock for this product" hint="Sold out shows automatically when stock reaches 0." checked={f.countStock} onChange={(v) => set('countStock', v)} />
        {f.countStock && isNew && (
          <Field label="How many bottles do you have now?" id="p-stock">
            <input id="p-stock" inputMode="numeric" value={f.stock ?? ''} onChange={(e) => set('stock', e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')))} />
          </Field>
        )}
        {f.countStock && (
          <Field label="Warn me when this many or fewer are left" id="p-low">
            <input id="p-low" inputMode="numeric" value={f.lowStockAt ?? ''} onChange={(e) => set('lowStockAt', e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')))} />
          </Field>
        )}
      </Card>

      {!isNew && data && data.moves.length > 0 && (
        <Card title="Stock history" hint={`${data.sold} sold and delivered in total.`}>
          <ul className="timeline">
            {data.moves.map((m, i) => (
              <li key={i}>
                <strong>{m.delta > 0 ? `+${m.delta}` : m.delta}</strong> <span>{m.reason}</span>
                <span className="hint">
                  {when(m.at)}
                  {m.byName ? ` · ${m.byName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(isNew || dirty) && (
        <div className="save-bar">
          <Btn block busy={busy} onClick={save}>
            {isNew ? 'Add product' : 'Save changes'}
          </Btn>
        </div>
      )}

      {stockSheet && data && <StockSheet p={data} mode={stockSheet} onClose={() => setStockSheet(null)} onDone={(p) => setData({ ...data, ...p })} />}
    </Screen>
  );
}

function StockCard({ p, onOpen }: { p: AdminProduct; onOpen: (m: 'add' | 'remove' | 'set') => void }) {
  return (
    <Card title="Stock">
      <div className="stock-row">
        <span className="stock-num">{p.stock === null ? '—' : Math.max(0, p.stock)}</span>
        <span className="hint">{p.stock === null ? 'Not counted yet. Tap Add stock when bottles arrive.' : p.stock === 1 ? 'bottle left' : 'bottles left'}</span>
      </div>
      <div className="row-btns">
        <Btn onClick={() => onOpen('add')}>
          <I.plus size={18} /> Add stock
        </Btn>
        <Btn kind="secondary" onClick={() => onOpen('remove')}>
          <I.minus size={18} /> Remove
        </Btn>
      </div>
      <button type="button" className="text-link" onClick={() => onOpen('set')}>
        I counted the shelf: set the exact number
      </button>
      {p.waiting > 0 && <p className="hint">{p.waiting} customer{p.waiting === 1 ? ' is' : 's are'} waiting. They’ll get a text when it’s back in stock.</p>}
    </Card>
  );
}

function StockSheet({ p, mode, onClose, onDone }: { p: AdminProduct; mode: 'add' | 'remove' | 'set'; onClose: () => void; onDone: (p: AdminProduct) => void }) {
  const [qty, setQty] = useState<number>(mode === 'set' ? Math.max(0, p.stock ?? 0) : 1);
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  const title = mode === 'add' ? 'New stock arrived' : mode === 'remove' ? 'Remove stock' : 'Set the exact number';
  const reasons = mode === 'remove' ? ['Damaged', 'Given as a gift', 'Used as a tester', 'Sold in the shop'] : [];
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="hint">{p.name}</p>
      <div className="stepper" role="group" aria-label="Number of bottles">
        <button type="button" onClick={() => setQty((q) => Math.max(0, q - 1))} aria-label="One less">
          <I.minus />
        </button>
        <input inputMode="numeric" value={qty} onChange={(e) => setQty(Number(e.target.value.replace(/\D/g, '') || 0))} aria-label="Bottles" />
        <button type="button" onClick={() => setQty((q) => q + 1)} aria-label="One more">
          <I.plus />
        </button>
      </div>
      {reasons.length > 0 && (
        <div className="field">
          <span className="field-label">Why?</span>
          <Choice label="Reason" options={reasons.map((r) => ({ id: r, label: r }))} value={reason} onChange={setReason} />
        </div>
      )}
      <Btn
        block
        busy={busy}
        onClick={() =>
          run(async () => {
            const r = await api<AdminProduct>(`/admin/products/${encodeURIComponent(p.id)}/stock`, { body: { mode, qty, reason: reason || undefined } });
            onDone(r);
            onClose();
          }, 'Stock updated')
        }
      >
        {mode === 'add' ? `Add ${qty}` : mode === 'remove' ? `Remove ${qty}` : `Set to ${qty}`}
      </Btn>
    </Sheet>
  );
}

function PhotoCard({ p, onDone }: { p: AdminProduct; onDone: (img: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [fit, setFit] = useState<'whole' | 'fill'>('whole');
  const { busy, run } = useAction();
  const upload = (file: File) =>
    run(async () => {
      const form = new FormData();
      form.append('photo', file);
      form.append('fit', fit);
      const r = await api<{ img: string }>(`/admin/products/${encodeURIComponent(p.id)}/photo`, { form });
      onDone(r.img);
    }, 'Photo saved');
  return (
    <Card title="Photo">
      <div className="photo">{p.img ? <img src={p.img} alt={p.name} width={320} height={320} /> : <span className="photo-empty"><I.camera size={40} /> No photo yet</span>}</div>
      <div className="field">
        <span className="field-label">How should the photo fit?</span>
        <Choice
          label="Photo fit"
          options={[
            { id: 'whole', label: 'Show the whole photo' },
            { id: 'fill', label: 'Fill the square' },
          ]}
          value={fit}
          onChange={setFit}
        />
        <span className="hint">“Whole photo” suits bottle pictures on white. “Fill” suits lifestyle photos.</span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = '';
        }}
      />
      <Btn block busy={busy} onClick={() => input.current?.click()}>
        <I.camera size={18} /> {p.img ? 'Change photo' : 'Add photo'}
      </Btn>
    </Card>
  );
}
