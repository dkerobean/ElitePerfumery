import { useLoad, type Integrations, type Me } from '../api';
import { Card, ErrorBox, I, Loading, Screen, money } from '../ui';

interface Summary {
  new: number;
  confirmed: number;
  onTheWay: number;
  notSent: number;
  receivedToday: number;
  deliveredToday: number;
  salesToday: number;
  lowStock: { id: string; name: string; line: string | null; stock: number }[];
  feesToAgree: number;
  integrations: Integrations;
}

const greeting = () => {
  const h = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Accra' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Home({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad<Summary>('/admin/summary', 30_000);

  const todo = data
    ? [
        data.new > 0 && {
          href: '#/orders?new',
          tone: 'new',
          Icon: I.orders,
          title: plural(data.new, 'new order to confirm', 'new orders to confirm'),
          text: 'Check the WhatsApp chat, then tap Confirm.',
        },
        data.feesToAgree > 0 && {
          href: '#/orders?new',
          tone: 'warn',
          Icon: I.truck,
          title: plural(data.feesToAgree, 'delivery fee to agree', 'delivery fees to agree'),
          text: 'Outside Accra and Kasoa: agree the fee with the customer and type it in.',
        },
        data.confirmed > 0 && {
          href: '#/orders?confirmed',
          tone: 'info',
          Icon: I.truck,
          title: plural(data.confirmed, 'order ready to send out', 'orders ready to send out'),
          text: 'Pick a rider for each one.',
        },
        data.notSent > 0 && {
          href: '#/orders?draft',
          tone: 'muted',
          Icon: I.phone,
          title: plural(data.notSent, 'person didn’t send their order', 'people didn’t send their order'),
          text: 'They filled in the form but never pressed send. A quick call often wins the sale.',
        },
        data.lowStock.length > 0 && {
          href: '#/products?low',
          tone: 'warn',
          Icon: I.box,
          title: plural(data.lowStock.length, 'product running low', 'products running low'),
          text: data.lowStock
            .slice(0, 3)
            .map((p) => `${p.name} (${Math.max(0, p.stock)} left)`)
            .join(', '),
        },
      ].filter(Boolean)
    : [];

  return (
    <Screen title={`${greeting()}, ${me.name.split(' ')[0]}`}>
      {loading && !data && <Loading />}
      {error && !data && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-label">Sales today</span>
              <span className="stat-value">{money(data.salesToday)}</span>
              <span className="hint">{plural(data.deliveredToday, 'order delivered', 'orders delivered')}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Orders today</span>
              <span className="stat-value">{data.receivedToday}</span>
              <span className="hint">{plural(data.onTheWay, 'on the way now', 'on the way now')}</span>
            </div>
          </div>

          <h2 className="section-title">What needs your attention</h2>
          {todo.length === 0 ? (
            <Card tone="good">
              <p className="all-good">
                <I.check /> All caught up. New orders will show here.
              </p>
            </Card>
          ) : (
            <ul className="todo">
              {todo.map((t) => {
                if (!t) return null;
                return (
                  <li key={t.title}>
                    <a href={t.href} className={`todo-item tone-${t.tone}`}>
                      <span className="todo-icon">
                        <t.Icon />
                      </span>
                      <span className="todo-text">
                        <strong>{t.title}</strong>
                        <span>{t.text}</span>
                      </span>
                      <I.next />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="section-title">Quick actions</h2>
          <div className="quick">
            <a href="#/products/new" className="quick-item">
              <I.plus /> Add a product
            </a>
            <a href="#/products?low" className="quick-item">
              <I.box /> Update stock
            </a>
            <a href="#/reports" className="quick-item">
              <I.chart /> See sales
            </a>
            <a href="#/help" className="quick-item">
              <I.message /> How to use this
            </a>
          </div>

          {me.role === 'owner' && (!data.integrations.sms || !data.integrations.paystack) && (
            <Card title="Not switched on yet" tone="plain">
              <ul className="plain-list">
                {!data.integrations.sms && <li>Text messages (SMS) to you and your customers.</li>}
                {!data.integrations.paystack && <li>Mobile Money and card payments on the website.</li>}
                {!data.integrations.meta && <li>Sales tracking for Facebook and Instagram ads.</li>}
              </ul>
              <p className="hint">Everything else works now. Your developer can switch these on once the accounts are ready.</p>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
