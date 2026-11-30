import { useEffect, useState, type FormEvent } from 'react';
import { api, type Me } from './api';
import { Btn, Field, I, Loading, Toaster, go, useRoute } from './ui';
import { Home } from './pages/Home';
import { OrderPage, Orders } from './pages/Orders';
import { ProductPage, Products } from './pages/Products';
import { CustomerPage, Customers } from './pages/Customers';
import { More } from './pages/More';
import { Reports } from './pages/Reports';
import { Promos } from './pages/Promos';
import { Messages } from './pages/Messages';
import { Team } from './pages/Team';
import { Settings } from './pages/Settings';
import { Rider } from './pages/Rider';
import { Help } from './pages/Help';

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    api<Me>('/auth/me')
      .then(setMe)
      .catch(() => setMe(null));
    const out = () => setMe(null);
    window.addEventListener('ep:signed-out', out);
    return () => window.removeEventListener('ep:signed-out', out);
  }, []);

  if (me === undefined)
    return (
      <div className="splash">
        <Loading />
      </div>
    );
  if (me === null) return <Login onIn={setMe} />;

  return (
    <>
      <Shell me={me} />
      <Toaster />
    </>
  );
}

function Login({ onIn }: { onIn: (m: Me) => void }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', { body: { phone, password } });
      onIn(await api<Me>('/auth/me'));
      go('home');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <img src="/img/mark-light.webp" alt="" width={64} height={64} className="login-mark" />
        <h1>Elite Perfumery</h1>
        <p className="hint">Sign in to manage your shop.</p>
        <Field label="Your phone number" id="login-phone">
          <input id="login-phone" type="tel" inputMode="tel" autoComplete="username" placeholder="024 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </Field>
        <Field label="Password" id="login-pw">
          <div className="pw">
            <input id="login-pw" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="pw-show" onClick={() => setShow((s) => !s)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
        </Field>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <Btn type="submit" busy={busy} block>
          Sign in
        </Btn>
        <p className="hint center">Forgot your password? Ask the shop owner to reset it under Staff &amp; riders.</p>
      </form>
    </main>
  );
}

const NAV = [
  { id: 'home', label: 'Home', Icon: I.home },
  { id: 'orders', label: 'Orders', Icon: I.orders },
  { id: 'products', label: 'Products', Icon: I.bottle },
  { id: 'customers', label: 'Customers', Icon: I.people },
  { id: 'more', label: 'More', Icon: I.more },
];

const MORE_IDS = ['more', 'reports', 'promos', 'messages', 'team', 'settings', 'help'];

function Shell({ me }: { me: Me }) {
  const [page, id] = useRoute();

  if (me.role === 'rider') {
    return (
      <div className="app app-rider">
        <main className="main">
          <Rider me={me} />
        </main>
      </div>
    );
  }

  const active = MORE_IDS.includes(page) ? 'more' : page === 'rider' ? 'more' : page;
  const screen = (() => {
    switch (page) {
      case 'orders':
        return id ? <OrderPage id={Number(id)} /> : <Orders />;
      case 'products':
        return id ? <ProductPage id={id} /> : <Products />;
      case 'customers':
        return id ? <CustomerPage id={Number(id)} /> : <Customers />;
      case 'more':
        return <More me={me} />;
      case 'reports':
        return <Reports />;
      case 'promos':
        return <Promos />;
      case 'messages':
        return <Messages me={me} />;
      case 'team':
        return <Team me={me} />;
      case 'settings':
        return <Settings me={me} />;
      case 'rider':
        return <Rider me={me} />;
      case 'help':
        return <Help />;
      default:
        return <Home me={me} />;
    }
  })();

  return (
    <div className="app">
      <nav className="nav" aria-label="Main">
        <div className="nav-brand">
          <img src="/img/mark-light.webp" alt="" width={36} height={36} />
          <span>Elite Perfumery</span>
        </div>
        {NAV.map(({ id: n, label, Icon }) => (
          <a key={n} href={`#/${n}`} className={`nav-item ${active === n ? 'is-on' : ''}`} aria-current={active === n ? 'page' : undefined}>
            <Icon />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <main className="main">{screen}</main>
    </div>
  );
}
