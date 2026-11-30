import { api, type Me } from '../api';
import { I, Screen } from '../ui';

export function More({ me }: { me: Me }) {
  const items = [
    { href: '#/reports', Icon: I.chart, title: 'Sales', text: 'Money in, best sellers, rider cash' },
    { href: '#/promos', Icon: I.tag, title: 'Discount codes', text: 'Codes for influencers and offers' },
    { href: '#/messages', Icon: I.message, title: 'Text messages', text: 'Send an offer, see texts sent' },
    { href: '#/rider', Icon: I.truck, title: 'Rider view', text: 'What your riders see on their phone' },
    ...(me.role === 'owner'
      ? [
          { href: '#/team', Icon: I.team, title: 'Staff & riders', text: 'Who can sign in, reset passwords' },
          { href: '#/settings', Icon: I.settings, title: 'Shop settings', text: 'Delivery fees, combo price, alerts' },
        ]
      : []),
    { href: '#/help', Icon: I.alert, title: 'How to use this', text: 'A short guide for every day' },
  ];
  return (
    <Screen title="More">
      <ul className="todo">
        {items.map((i) => (
          <li key={i.href}>
            <a href={i.href} className="todo-item tone-plain">
              <span className="todo-icon">
                <i.Icon />
              </span>
              <span className="todo-text">
                <strong>{i.title}</strong>
                <span>{i.text}</span>
              </span>
              <I.next />
            </a>
          </li>
        ))}
      </ul>
      <p className="hint center">
        Signed in as {me.name} ({me.role === 'owner' ? 'owner' : 'staff'})
      </p>
      <button
        type="button"
        className="btn btn-ghost btn-block"
        onClick={async () => {
          await api('/auth/logout', { body: {} }).catch(() => undefined);
          window.location.hash = '';
          window.location.reload();
        }}
      >
        <I.logout /> Sign out
      </button>
    </Screen>
  );
}
