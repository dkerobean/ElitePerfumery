import { useState } from 'react';
import { api, useLoad, type Me } from '../api';
import { Btn, Card, Contact, Empty, ErrorBox, Field, I, LinkBtn, Loading, MoneyInput, Pill, Screen, Sheet, money, useAction, when } from '../ui';

interface Delivery {
  id: number;
  ref: string;
  status: 'confirmed' | 'out_for_delivery' | 'delivered';
  name: string | null;
  phone: string;
  area: string;
  zone: string;
  items: string | null;
  due: number;
  feeKnown: boolean;
  paid: boolean;
  cashCollected: number | null;
  deliveredAt: string | null;
}

export function Rider({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad<{ orders: Delivery[]; cashToday: number }>('/rider/orders', 30_000);
  const [done, setDone] = useState<Delivery | null>(null);
  const [cash, setCash] = useState<number | null>(null);
  const { busy, run } = useAction();
  const isRider = me.role === 'rider';

  const open = data?.orders.filter((o) => o.status !== 'delivered') ?? [];
  const finished = data?.orders.filter((o) => o.status === 'delivered') ?? [];

  return (
    <Screen title={isRider ? `Hi ${me.name.split(' ')[0]}` : 'Rider view'} backTo={isRider ? undefined : 'more'}>
      {!isRider && <p className="hint">This is what a rider sees on their phone. It shows deliveries assigned to you.</p>}
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-label">Deliveries left</span>
              <span className="stat-value">{open.length}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Cash collected today</span>
              <span className="stat-value">{money(data.cashToday)}</span>
            </div>
          </div>

          {open.length === 0 && <Empty title="No deliveries right now.">New deliveries appear here when the shop sends them to you.</Empty>}
          {open.map((o) => (
            <Card key={o.id}>
              <div className="delivery-head">
                <strong className="big-line">{o.name || 'Customer'}</strong>
                {o.status === 'out_for_delivery' ? <Pill tone="warn">On the way</Pill> : <Pill tone="info">Ready to pick up</Pill>}
              </div>
              <p className="line">
                <I.map size={18} /> {o.area}
              </p>
              <p className="hint">{o.items}</p>
              <div className={`collect ${o.due === 0 ? 'collect-paid' : ''}`}>
                {o.due === 0 ? 'Already paid. Collect nothing.' : <>Collect {money(o.due)}{!o.feeKnown && ' + delivery fee'}</>}
              </div>
              <Contact phone={o.phone} />
              <LinkBtn href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.area + ', Ghana')}`}>
                <I.map size={18} /> Directions
              </LinkBtn>
              {o.status === 'confirmed' ? (
                <Btn block busy={busy} onClick={() => run(async () => { await api(`/rider/orders/${o.id}/start`, { body: {} }); await reload(); }, 'The customer has been told you’re on the way')}>
                  <I.truck /> I’m on my way
                </Btn>
              ) : (
                <Btn
                  block
                  busy={busy}
                  onClick={() => {
                    setCash(o.due);
                    setDone(o);
                  }}
                >
                  <I.check /> Delivered
                </Btn>
              )}
            </Card>
          ))}

          {finished.length > 0 && (
            <>
              <h2 className="section-title">Delivered today</h2>
              <ul className="list">
                {finished.map((o) => (
                  <li key={o.id} className="list-item static">
                    <span className="li-main">
                      <span className="li-top">
                        <strong>{o.name || o.ref}</strong>
                        <span className="li-money">{money(o.cashCollected ?? 0)}</span>
                      </span>
                      <span className="li-sub">
                        {o.area} · {when(o.deliveredAt)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {isRider && (
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={async () => {
                await api('/auth/logout', { body: {} }).catch(() => undefined);
                window.location.reload();
              }}
            >
              <I.logout /> Sign out
            </button>
          )}
        </>
      )}

      {done && (
        <Sheet title="Delivered" onClose={() => setDone(null)}>
          <Field label="How much cash did you collect?" id="r-cash" hint={done.due === 0 ? 'This order was already paid. Enter 0.' : `You should collect ${money(done.due)}.`}>
            <MoneyInput id="r-cash" value={cash} onChange={setCash} allowEmpty />
          </Field>
          <Btn
            block
            busy={busy}
            disabled={cash === null}
            onClick={() =>
              run(async () => {
                await api(`/rider/orders/${done.id}/delivered`, { body: { cashCollected: cash } });
                setDone(null);
                await reload();
              }, 'Great job! Marked as delivered.')
            }
          >
            Confirm delivered
          </Btn>
        </Sheet>
      )}
    </Screen>
  );
}
