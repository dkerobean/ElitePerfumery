import { useState } from 'react';
import { useLoad } from '../api';
import { Card, Choice, ErrorBox, Loading, Screen, money } from '../ui';

interface Report {
  from: string;
  to: string;
  orders: number;
  sales: number;
  discounts: number;
  average: number;
  received: number;
  cancelled: number;
  notSent: number;
  onlinePaid: number;
  byDay: { day: string; orders: number; sales: number }[];
  bestSellers: { name: string; qty: number; sales: number }[];
  byZone: { zone: string; orders: number; sales: number }[];
  byPromo: { code: string; orders: number; sales: number; discounts: number }[];
  riderCash: { rider: string; deliveries: number; expected: number; collected: number }[];
}

type Period = 'today' | '7' | '30' | 'month';
const accraToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' });
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' });

function range(p: Period) {
  const to = accraToday();
  if (p === 'today') return { from: to, to };
  if (p === '7') return { from: daysAgo(6), to };
  if (p === '30') return { from: daysAgo(29), to };
  return { from: to.slice(0, 8) + '01', to };
}

/** Every day in the range, so days with no sales show as empty bars rather than disappearing. */
function fillDays(from: string, to: string, rows: Report['byDay']) {
  const out: { day: string; sales: number; orders: number }[] = [];
  const map = new Map(rows.map((r) => [r.day, r]));
  for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d = new Date(d.getTime() + 86_400_000)) {
    const key = d.toISOString().slice(0, 10);
    out.push({ day: key, sales: map.get(key)?.sales ?? 0, orders: map.get(key)?.orders ?? 0 });
  }
  return out;
}

const dayLabel = (iso: string, many: boolean) => {
  const d = new Date(iso + 'T12:00:00Z');
  return many ? String(d.getUTCDate()) : d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
};

export function Reports() {
  const [period, setPeriod] = useState<Period>('7');
  const r = range(period);
  const { data, error, loading, reload } = useLoad<Report>(`/admin/reports?from=${r.from}&to=${r.to}`);
  const days = data ? fillDays(data.from, data.to, data.byDay) : [];
  const max = Math.max(1, ...days.map((d) => d.sales));

  return (
    <Screen title="Sales" backTo="more">
      <Choice
        label="Period"
        options={[
          { id: 'today', label: 'Today' },
          { id: '7', label: 'Last 7 days' },
          { id: '30', label: 'Last 30 days' },
          { id: 'month', label: 'This month' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      <p className="hint">Sales count orders once they are delivered.</p>

      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-label">Sales</span>
              <span className="stat-value">{money(data.sales)}</span>
              <span className="hint">{data.orders} delivered</span>
            </div>
            <div className="stat">
              <span className="stat-label">Average order</span>
              <span className="stat-value">{money(data.average)}</span>
              <span className="hint">{data.received} orders received</span>
            </div>
            <div className="stat">
              <span className="stat-label">Paid online</span>
              <span className="stat-value">{money(data.onlinePaid)}</span>
              <span className="hint">Mobile Money and card</span>
            </div>
            <div className="stat">
              <span className="stat-label">Never sent</span>
              <span className="stat-value">{data.notSent}</span>
              <span className="hint">{data.cancelled} cancelled</span>
            </div>
          </div>

          {days.length > 1 && (
            <Card title="Sales by day">
              <div className="bars" role="img" aria-label="Sales by day">
                {days.map((d) => (
                  <div key={d.day} className="bar-col" title={`${d.day}: ${money(d.sales)} (${d.orders} orders)`}>
                    <span className="bar-val">{d.sales > 0 && days.length <= 10 ? money(d.sales).replace('GH₵', '') : ''}</span>
                    <span className="bar" style={{ height: `${(d.sales / max) * 100}%` }} />
                    <span className="bar-label">{dayLabel(d.day, days.length > 10)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="Best sellers">
            {data.bestSellers.length === 0 ? (
              <p className="hint">Nothing delivered in this period yet.</p>
            ) : (
              <ol className="rank">
                {data.bestSellers.map((b) => (
                  <li key={b.name}>
                    <span>{b.name}</span>
                    <span>
                      {b.qty} sold · {money(b.sales)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title="Cash from riders" hint="Compare what each rider should have collected with what they handed in.">
            {data.riderCash.length === 0 ? (
              <p className="hint">No rider deliveries in this period.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Rider</th>
                    <th>Trips</th>
                    <th>Should collect</th>
                    <th>Collected</th>
                  </tr>
                </thead>
                <tbody>
                  {data.riderCash.map((r) => (
                    <tr key={r.rider} className={r.collected < r.expected ? 'row-warn' : undefined}>
                      <td>{r.rider}</td>
                      <td>{r.deliveries}</td>
                      <td>{money(r.expected)}</td>
                      <td>
                        {money(r.collected)}
                        {r.collected < r.expected && <span className="short"> {money(r.expected - r.collected)} short</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Where orders go">
            {data.byZone.length === 0 ? (
              <p className="hint">No deliveries yet.</p>
            ) : (
              <ol className="rank">
                {data.byZone.map((z) => (
                  <li key={z.zone}>
                    <span>{z.zone}</span>
                    <span>
                      {z.orders} · {money(z.sales)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {data.byPromo.length > 0 && (
            <Card title="Discount codes used">
              <ol className="rank">
                {data.byPromo.map((p) => (
                  <li key={p.code}>
                    <span>{p.code}</span>
                    <span>
                      {p.orders} orders · {money(p.sales)}
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
