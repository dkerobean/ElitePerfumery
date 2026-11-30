import { useState } from 'react';
import { api, useLoad, type Me, type Role } from '../api';
import { Btn, Card, Choice, ErrorBox, Field, I, Loading, Pill, Screen, Sheet, phoneDisplay, useAction } from '../ui';

interface Person {
  id: number;
  name: string;
  phone: string;
  role: Role;
  active: number;
}

const ROLE_WORDS: Record<Role, { label: string; text: string }> = {
  owner: { label: 'Owner', text: 'Can do everything, including settings and staff.' },
  staff: { label: 'Staff', text: 'Orders, products, stock and customers.' },
  rider: { label: 'Rider', text: 'Only sees their own deliveries.' },
};

export function Team({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad<Person[]>(me.role === 'owner' ? '/admin/team' : null);
  const [editing, setEditing] = useState<Person | 'new' | null>(null);

  if (me.role !== 'owner')
    return (
      <Screen title="Staff & riders" backTo="more">
        <p>Only the owner can manage staff.</p>
      </Screen>
    );

  return (
    <Screen
      title="Staff & riders"
      backTo="more"
      action={
        <Btn small onClick={() => setEditing('new')}>
          <I.plus size={18} /> Add
        </Btn>
      }
    >
      <p className="hint">Everyone here signs in with their own phone number and password.</p>
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      <ul className="list">
        {data?.map((p) => (
          <li key={p.id}>
            <button type="button" className="list-item" onClick={() => setEditing(p)}>
              <span className="li-main">
                <span className="li-top">
                  <strong>{p.name}</strong>
                </span>
                <span className="li-sub">{phoneDisplay(p.phone)}</span>
                <span className="li-tags">
                  <Pill tone={p.role === 'owner' ? 'new' : p.role === 'rider' ? 'warn' : 'info'}>{ROLE_WORDS[p.role].label}</Pill>
                  {!p.active && <Pill tone="muted">Switched off</Pill>}
                  {p.id === me.id && <Pill tone="plain">You</Pill>}
                </span>
              </span>
              <I.next />
            </button>
          </li>
        ))}
      </ul>
      {editing && (
        <PersonSheet
          person={editing === 'new' ? null : editing}
          me={me}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </Screen>
  );
}

function PersonSheet({ person, me, onClose, onSaved }: { person: Person | null; me: Me; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(person?.name ?? '');
  const [phone, setPhone] = useState(person ? phoneDisplay(person.phone) : '');
  const [role, setRole] = useState<Role>(person?.role ?? 'rider');
  const [password, setPassword] = useState('');
  const { busy, run } = useAction();

  const save = () =>
    run(async () => {
      if (person) {
        await api(`/admin/team/${person.id}`, { method: 'PATCH', body: { name, role, ...(password ? { password } : {}) } });
      } else {
        await api('/admin/team', { body: { name, phone, role, password } });
      }
      onSaved();
    }, person ? 'Saved' : `Added. Tell ${name.split(' ')[0] || 'them'} their phone number and password.`);

  const toggleActive = () =>
    run(async () => {
      await api(`/admin/team/${person!.id}`, { method: 'PATCH', body: { active: !person!.active } });
      onSaved();
    }, person!.active ? 'Switched off. They can no longer sign in.' : 'Switched back on');

  return (
    <Sheet title={person ? person.name : 'Add someone'} onClose={onClose}>
      <Field label="Name" id="t-name">
        <input id="t-name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {!person && (
        <Field label="Phone number" id="t-phone" hint="They use this to sign in.">
          <input id="t-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="024 123 4567" />
        </Field>
      )}
      <div className="field">
        <span className="field-label">What can they do?</span>
        <Choice label="Role" options={(['rider', 'staff', 'owner'] as Role[]).map((r) => ({ id: r, label: ROLE_WORDS[r].label }))} value={role} onChange={setRole} />
        <span className="hint">{ROLE_WORDS[role].text}</span>
      </div>
      <Field label={person ? 'New password (leave empty to keep the current one)' : 'Password'} id="t-pw" hint="At least 8 characters. Tell them in person or by phone, not in a group chat.">
        <input id="t-pw" type="text" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Btn block busy={busy} onClick={save}>
        {person ? 'Save' : 'Add'}
      </Btn>
      {person && person.id !== me.id && (
        <Card tone="plain">
          <Btn kind={person.active ? 'danger' : 'secondary'} block busy={busy} onClick={toggleActive}>
            {person.active ? 'Switch off their sign-in' : 'Switch their sign-in back on'}
          </Btn>
          <p className="hint">Use this when someone leaves. Their past orders and deliveries stay.</p>
        </Card>
      )}
    </Sheet>
  );
}
