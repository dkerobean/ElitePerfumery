import { useEffect, useState } from 'react';
import { api, useLoad, type Status } from '../api';
import { Btn, Card, Contact, Empty, ErrorBox, I, Loading, Pill, STATUS_TONE, Screen, Toggle, money, phoneDisplay, useAction, when } from '../ui';

interface Row {
  id: number;
  name: string | null;
  phone: string;
  marketingOptIn: number;
  orders: number;
  spent: number;
  lastOrder: string | null;
}

export function Customers() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(q.trim()), 350);
    return () => window.clearTimeout(id);
  }, [q]);
  const { data, error, loading, reload } = useLoad<Row[]>(`/admin/customers?q=${encodeURIComponent(query)}`);

  return (
    <Screen title="Customers">
      <div className="search">
        <I.search />
        <input type="search" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
      </div>
      <p className="hint tab-hint">Everyone who has sent an order. Newest first.</p>
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && <Empty title={query ? 'No customers match that search.' : 'No customers yet.'}>Customers appear here after their first order.</Empty>}
      <ul className="list">
        {data?.map((c) => (
          <li key={c.id}>
            <a href={`#/customers/${c.id}`} className="list-item">
              <span className="li-main">
                <span className="li-top">
                  <strong>{c.name || phoneDisplay(c.phone)}</strong>
                  <span className="li-money">{money(c.spent)}</span>
                </span>
                <span className="li-sub">
                  {phoneDisplay(c.phone)} · {c.orders} order{c.orders === 1 ? '' : 's'}
                  {c.lastOrder ? ` · last ${when(c.lastOrder)}` : ''}
                </span>
                <span className="li-tags">
                  {c.orders >= 2 && <Pill tone="good">Repeat customer</Pill>}
                  {!!c.marketingOptIn && <Pill tone="info">Gets offers</Pill>}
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

interface Detail {
  id: number;
  name: string | null;
  phone: string;
  marketingOptIn: number;
  notes: string | null;
  createdAt: string;
  favourites: { name: string; qty: number }[];
  orders: { id: number; ref: string; status: Status; statusWords: string; total: number; items: string; createdAt: string }[];
}

export function CustomerPage({ id }: { id: number }) {
  const { data, error, loading, reload, setData } = useLoad<Detail>(`/admin/customers/${id}`);
  const [notes, setNotes] = useState<string | null>(null);
  const { busy, run } = useAction();

  if (loading && !data) return <Screen title="Customer" backTo="customers"><Loading /></Screen>;
  if (error && !data) return <Screen title="Customer" backTo="customers"><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (!data) return null;
  const spent = data.orders.filter((o) => o.status === 'delivered').reduce((n, o) => n + o.total, 0);
  const noteValue = notes ?? data.notes ?? '';

  return (
    <Screen title={data.name || phoneDisplay(data.phone)} backTo="customers">
      <Card>
        <p className="big-line">{phoneDisplay(data.phone)}</p>
        <p className="hint">
          Customer since {when(data.createdAt)} · {data.orders.length} order{data.orders.length === 1 ? '' : 's'} · {money(spent)} spent
        </p>
        <Contact phone={data.phone} />
      </Card>

      {data.favourites.length > 0 && (
        <Card title="What they like" hint="Their most-bought products. Good for recommending the next one.">
          <ul className="plain-list">
            {data.favourites.map((f) => (
              <li key={f.name}>
                {f.name} ({f.qty})
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <Toggle
          label="Send them offers by text"
          hint="Only switch on if they agreed. They can ask you to stop at any time."
          checked={!!data.marketingOptIn}
          onChange={(v) =>
            run(async () => {
              await api(`/admin/customers/${id}`, { method: 'PATCH', body: { marketingOptIn: v } });
              setData({ ...data, marketingOptIn: v ? 1 : 0 });
            }, v ? 'They’ll get offers' : 'No more offers to them')
          }
        />
      </Card>

      <Card title="Notes" hint="Only staff see this. e.g. favourite scents, birthday, delivery tips.">
        <textarea rows={3} value={noteValue} onChange={(e) => setNotes(e.target.value)} aria-label="Notes about this customer" />
        <Btn
          kind="secondary"
          small
          busy={busy}
          disabled={noteValue === (data.notes ?? '')}
          onClick={() =>
            run(async () => {
              await api(`/admin/customers/${id}`, { method: 'PATCH', body: { notes: noteValue } });
              setData({ ...data, notes: noteValue });
              setNotes(null);
            }, 'Note saved')
          }
        >
          Save note
        </Btn>
      </Card>

      <h2 className="section-title">Orders</h2>
      <ul className="list">
        {data.orders.map((o) => (
          <li key={o.id}>
            <a href={`#/orders/${o.id}`} className="list-item">
              <span className="li-main">
                <span className="li-top">
                  <strong>{o.ref}</strong>
                  <span className="li-money">{money(o.total)}</span>
                </span>
                <span className="li-sub">{o.items}</span>
                <span className="li-tags">
                  <Pill tone={STATUS_TONE[o.status]}>{o.statusWords}</Pill>
                  <span className="hint">{when(o.createdAt)}</span>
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
