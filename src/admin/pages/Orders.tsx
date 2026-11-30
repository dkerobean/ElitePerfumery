import { useEffect, useState } from 'react';
import { api, useLoad, type OrderDetail, type OrderListItem, type Status } from '../api';
import {
  Btn,
  Card,
  Contact,
  Empty,
  ErrorBox,
  Field,
  I,
  Loading,
  MoneyInput,
  Pill,
  STATUS_TONE,
  Screen,
  Sheet,
  money,
  phoneDisplay,
  useAction,
  when,
} from '../ui';

const TABS: { id: Status | 'all'; label: string; hint: string }[] = [
  { id: 'new', label: 'New', hint: 'Orders customers just sent. Check the WhatsApp chat, then confirm.' },
  { id: 'confirmed', label: 'To send out', hint: 'Confirmed orders waiting for a rider.' },
  { id: 'out_for_delivery', label: 'On the way', hint: 'With a rider right now.' },
  { id: 'delivered', label: 'Delivered', hint: 'Finished orders, newest first.' },
  { id: 'draft', label: 'Not sent', hint: 'These people filled in the order form but never pressed send on WhatsApp. Call them: many still want to buy.' },
  { id: 'cancelled', label: 'Cancelled', hint: 'Orders that were called off.' },
];

const hashQuery = () => window.location.hash.split('?')[1] ?? '';

export function Orders() {
  const initial = (TABS.find((t) => t.id === hashQuery())?.id ?? 'new') as Status | 'all';
  const [tab, setTab] = useState<Status | 'all'>(initial);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(q.trim()), 350);
    return () => window.clearTimeout(id);
  }, [q]);
  const status = query ? 'all' : tab;
  const { data, error, loading, reload } = useLoad<{ orders: OrderListItem[]; counts: Record<string, number> }>(
    `/admin/orders?status=${status}&q=${encodeURIComponent(query)}`,
    30_000
  );
  const pick = (t: Status | 'all') => {
    setTab(t);
    history.replaceState(null, '', `#/orders?${t}`);
  };
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <Screen title="Orders">
      <div className="search">
        <I.search />
        <input type="search" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
      </div>

      {!query && (
        <>
          <div className="tabs" role="tablist" aria-label="Order status">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'is-on' : ''}`} onClick={() => pick(t.id)}>
                {t.label}
                {!!data?.counts[t.id] && t.id !== 'delivered' && t.id !== 'cancelled' && <span className="tab-count">{data.counts[t.id]}</span>}
              </button>
            ))}
          </div>
          <p className="hint tab-hint">{current.hint}</p>
        </>
      )}

      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.orders.length === 0 && <Empty title={query ? 'No orders match that search.' : `No ${current.label.toLowerCase()} orders right now.`} />}
      {data && data.orders.length > 0 && (
        <ul className="list">
          {data.orders.map((o) => (
            <li key={o.id}>
              <a href={`#/orders/${o.id}`} className="list-item">
                <span className="li-main">
                  <span className="li-top">
                    <strong>{o.name || phoneDisplay(o.phone)}</strong>
                    <span className="li-money">{money(o.total)}{!o.feeKnown && ' +'}</span>
                  </span>
                  <span className="li-sub">{o.items}</span>
                  <span className="li-sub">
                    {o.area} · {when(o.submittedAt ?? o.createdAt)}
                  </span>
                  <span className="li-tags">
                    {query && <Pill tone={STATUS_TONE[o.status]}>{o.statusWords}</Pill>}
                    {o.paymentStatus === 'paid' && <Pill tone="good">Paid online</Pill>}
                    {o.paymentStatus === 'part_paid' && <Pill tone="info">Deposit paid</Pill>}
                    {!o.feeKnown && o.status !== 'draft' && <Pill tone="warn">Agree delivery fee</Pill>}
                    {o.riderName && o.status === 'out_for_delivery' && <Pill tone="plain">{o.riderName}</Pill>}
                    {o.status === 'draft' && o.orderedLater && <Pill tone="good">Ordered later</Pill>}
                  </span>
                </span>
                <I.next />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}

/* ---------------- one order ---------------- */

const EVENT_WORDS: Record<string, string> = {
  created: 'Form filled in',
  'status:new': 'Order sent',
  'status:confirmed': 'Confirmed',
  'status:out_for_delivery': 'Sent out with rider',
  'status:delivered': 'Delivered',
  'status:cancelled': 'Cancelled',
  'status:draft': 'Moved back',
  rider: 'Rider chosen',
  fee: 'Delivery fee',
  payment: 'Payment',
};

export function OrderPage({ id }: { id: number }) {
  const { data: o, error, loading, reload, setData } = useLoad<OrderDetail>(`/admin/orders/${id}`, 20_000);
  const riders = useLoad<{ id: number; name: string; phone: string; role: string }[]>('/admin/riders');
  const { busy, run } = useAction();
  const [riderId, setRiderId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'deliver' | 'cancel' | 'paid'>(null);
  const [cash, setCash] = useState<number | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!o) return;
    setRiderId((r) => r ?? o.rider?.id ?? null);
    setFee((f) => f ?? o.deliveryFee);
    setNotes((n) => (n === '' ? (o.staffNotes ?? '') : n));
  }, [o]);

  const move = (status: Status, extra: Record<string, unknown> = {}, ok?: string) =>
    run(async () => {
      const d = await api<OrderDetail>(`/admin/orders/${id}/status`, { body: { status, ...extra } });
      setData(d);
      setSheet(null);
      return d;
    }, ok);

  const patch = (body: Record<string, unknown>, ok: string) =>
    run(async () => {
      const d = await api<OrderDetail>(`/admin/orders/${id}`, { method: 'PATCH', body });
      setData(d);
      setSheet(null);
    }, ok);

  if (loading && !o) return <Screen title="Order" backTo="orders"><Loading /></Screen>;
  if (error && !o) return <Screen title="Order" backTo="orders"><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (!o) return null;

  const riderList = riders.data ?? [];
  const undo = o.next.find((n) => n !== o.next[0] && n !== 'cancelled');

  return (
    <Screen title={`Order ${o.ref}`} backTo={`orders?${o.status}`}>
      <div className="order-status">
        <Pill tone={STATUS_TONE[o.status]}>{o.statusWords}</Pill>
        <span className="hint">{o.source === 'combo' ? 'Black Friday combo' : 'Shop order'} · {when(o.submittedAt ?? o.createdAt)}</span>
      </div>

      {/* ---- the one main thing to do next ---- */}
      {o.status === 'draft' && (
        <Card title="This order was never sent" tone="warn" hint="The customer filled in the form but didn’t press send on WhatsApp. Call or message them to finish the sale.">
          <Contact phone={o.phone} />
          <Btn kind="secondary" block busy={busy} onClick={() => move('new', {}, 'Moved to New orders')}>
            They’ve ordered: move to New orders
          </Btn>
        </Card>
      )}

      {(o.status === 'new' || o.status === 'confirmed') && !o.feeKnown && (
        <Card title="Agree the delivery fee" tone="warn" hint={`${o.zone} has no fixed fee. Agree it with the customer on WhatsApp, then type it here so the total is right.`}>
          <Field label="Delivery fee" id="fee">
            <MoneyInput id="fee" value={fee} onChange={setFee} allowEmpty placeholder="e.g. 80" />
          </Field>
          <Btn block busy={busy} disabled={fee === null} onClick={() => patch({ deliveryFee: fee }, 'Delivery fee saved')}>
            Save delivery fee
          </Btn>
        </Card>
      )}

      {o.status === 'new' && (
        <Card tone="plain">
          <p className="next-text">Check the customer’s WhatsApp message, then confirm. They’ll get a text saying their order is confirmed.</p>
          <Btn block busy={busy} onClick={() => move('confirmed', {}, 'Order confirmed')}>
            <I.check /> Confirm order
          </Btn>
        </Card>
      )}

      {o.status === 'confirmed' && (
        <Card tone="plain">
          <Field label="Who is delivering it?" id="rider" hint={riderList.length ? undefined : 'Add riders under More → Staff & riders.'}>
            <select id="rider" value={riderId ?? ''} onChange={(e) => setRiderId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Choose a rider…</option>
              {riderList.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.role !== 'rider' ? ' (staff)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Btn block busy={busy} disabled={!riderId} onClick={() => move('out_for_delivery', { riderId }, 'Sent out')}>
            <I.truck /> Send out with this rider
          </Btn>
        </Card>
      )}

      {o.status === 'out_for_delivery' && (
        <Card tone="plain">
          <p className="next-text">
            With <strong>{o.rider?.name ?? 'the rider'}</strong>. When the customer has the order, mark it delivered.
          </p>
          <Btn
            block
            busy={busy}
            onClick={() => {
              setCash(o.due);
              setSheet('deliver');
            }}
          >
            <I.check /> Mark as delivered
          </Btn>
        </Card>
      )}

      {o.status === 'delivered' && (
        <Card tone="good">
          <p className="all-good">
            <I.check /> Delivered {when(o.deliveredAt)}
            {o.cashCollected !== null && <> · cash collected {money(o.cashCollected)}</>}
          </p>
        </Card>
      )}

      {o.status === 'cancelled' && (
        <Card tone="plain">
          <Btn kind="secondary" block busy={busy} onClick={() => move('new', {}, 'Order reopened')}>
            Reopen this order
          </Btn>
        </Card>
      )}

      {/* ---- customer ---- */}
      <Card title="Customer">
        <p className="big-line">{o.name || 'No name given'}</p>
        <p className="line">{phoneDisplay(o.phone)}</p>
        <p className="line">
          <I.map size={18} /> {o.area} <span className="hint">({o.zone})</span>
        </p>
        {o.customerOrders > 1 && <p className="hint">Has ordered {o.customerOrders} times.</p>}
        <Contact phone={o.phone} />
        {o.customerId && (
          <a className="text-link" href={`#/customers/${o.customerId}`}>
            See all their orders
          </a>
        )}
      </Card>

      {/* ---- items + money ---- */}
      <Card title="What they ordered">
        <ul className="lines">
          {o.items.map((i) => (
            <li key={i.productId + i.name}>
              <span>
                {i.qty} × {i.name}
              </span>
              <span>{i.unitPrice === null ? 'Price to agree' : money(i.unitPrice * i.qty)}</span>
            </li>
          ))}
          {o.discount > 0 && (
            <li>
              <span>Discount{o.promoCode ? ` (${o.promoCode})` : ''}</span>
              <span>−{money(o.discount)}</span>
            </li>
          )}
          <li>
            <span>Delivery · {o.zone}</span>
            <span>{o.deliveryFee === null ? 'Not agreed yet' : money(o.deliveryFee)}</span>
          </li>
          <li className="lines-total">
            <span>Total</span>
            <span>
              {money(o.total)}
              {o.deliveryFee === null && ' + delivery'}
            </span>
          </li>
          {o.amountPaid > 0 && (
            <li>
              <span>Already paid</span>
              <span>−{money(o.amountPaid)}</span>
            </li>
          )}
          <li className="lines-due">
            <span>To collect on delivery</span>
            <span>{money(o.due)}</span>
          </li>
        </ul>
        {o.status !== 'cancelled' && o.due > 0 && (
          <button type="button" className="text-link" onClick={() => { setCash(null); setSheet('paid'); }}>
            Customer paid some by MoMo transfer? Record it
          </button>
        )}
      </Card>

      <Card title="Notes for the team" hint="Only staff see this.">
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Call before arriving. Gate is blue." aria-label="Notes for the team" />
        <Btn kind="secondary" small busy={busy} disabled={notes === (o.staffNotes ?? '')} onClick={() => patch({ staffNotes: notes }, 'Note saved')}>
          Save note
        </Btn>
      </Card>

      <Card title="History">
        <ul className="timeline">
          {o.events.map((e, i) => (
            <li key={i}>
              <strong>{EVENT_WORDS[e.kind] ?? e.kind}</strong>
              {e.note && <span>{e.note}</span>}
              <span className="hint">
                {when(e.at)}
                {e.byName ? ` · ${e.byName}` : ''}
              </span>
            </li>
          ))}
        </ul>
        {o.messages.length > 0 && (
          <>
            <h3 className="sub-title">Texts sent</h3>
            <ul className="timeline">
              {o.messages.map((m, i) => (
                <li key={i}>
                  <span>{m.body}</span>
                  <span className="hint">
                    {when(m.createdAt)} · {m.status === 'sent' ? 'Sent' : m.status === 'skipped' ? 'Not sent (texts not switched on)' : m.status === 'failed' ? 'Failed' : 'Sending'}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* ---- less common actions ---- */}
      <div className="danger-zone">
        {undo && (
          <Btn kind="ghost" busy={busy} onClick={() => move(undo, {}, 'Moved back')}>
            Undo: move back to “{TABS.find((t) => t.id === undo)?.label ?? undo}”
          </Btn>
        )}
        {o.next.includes('cancelled') && (
          <Btn kind="ghost" onClick={() => setSheet('cancel')}>
            Cancel this order
          </Btn>
        )}
      </div>

      {sheet === 'deliver' && (
        <Sheet title="Mark as delivered" onClose={() => setSheet(null)}>
          <Field label="How much cash did the rider collect?" id="cash" hint={o.due === 0 ? 'This order was already paid, so this is usually 0.' : `Expected: ${money(o.due)}`}>
            <MoneyInput id="cash" value={cash} onChange={setCash} allowEmpty />
          </Field>
          <Btn block busy={busy} disabled={cash === null} onClick={() => move('delivered', { cashCollected: cash }, 'Marked as delivered')}>
            Confirm delivered
          </Btn>
        </Sheet>
      )}
      {sheet === 'cancel' && (
        <Sheet title="Cancel this order?" onClose={() => setSheet(null)}>
          <p>The order moves to Cancelled. Any stock it used goes back on the shelf. You can reopen it later.</p>
          <div className="row-btns">
            <Btn kind="secondary" onClick={() => setSheet(null)}>
              Keep order
            </Btn>
            <Btn kind="danger" busy={busy} onClick={() => move('cancelled', {}, 'Order cancelled')}>
              Yes, cancel it
            </Btn>
          </div>
        </Sheet>
      )}
      {sheet === 'paid' && (
        <Sheet title="Record a payment" onClose={() => setSheet(null)}>
          <Field label="Amount received" id="paid" hint="For Mobile Money sent straight to your number, or cash paid in the shop.">
            <MoneyInput id="paid" value={cash} onChange={setCash} allowEmpty />
          </Field>
          <Btn block busy={busy} disabled={!cash} onClick={() => patch({ paidCash: cash }, 'Payment recorded')}>
            Save payment
          </Btn>
        </Sheet>
      )}
    </Screen>
  );
}

