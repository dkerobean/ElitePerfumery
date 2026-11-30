import { useState } from 'react';
import { api, useLoad } from '../api';
import { Btn, Card, Choice, Empty, ErrorBox, Field, I, Loading, MoneyInput, Pill, Screen, Sheet, Toggle, money, useAction } from '../ui';

interface Promo {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  label: string | null;
  max_uses: number | null;
  min_total: number | null;
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
  uses: number;
  sales: number;
}

const describe = (p: Promo) => (p.kind === 'percent' ? `${p.value}% off` : `${money(p.value)} off`);

export function Promos() {
  const { data, error, loading, reload } = useLoad<Promo[]>('/admin/promos');
  const [editing, setEditing] = useState<Promo | 'new' | null>(null);

  return (
    <Screen
      title="Discount codes"
      backTo="more"
      action={
        <Btn small onClick={() => setEditing('new')}>
          <I.plus size={18} /> New
        </Btn>
      }
    >
      <p className="hint">Give a code to an influencer or put it in an ad. Customers type it at checkout. You can see how many sales each code brings.</p>
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && <Empty title="No discount codes yet.">Tap New to make one.</Empty>}
      <ul className="list">
        {data?.map((p) => (
          <li key={p.code}>
            <button type="button" className="list-item" onClick={() => setEditing(p)}>
              <span className="li-main">
                <span className="li-top">
                  <strong className="code">{p.code}</strong>
                  <span className="li-money">{describe(p)}</span>
                </span>
                {p.label && <span className="li-sub">{p.label}</span>}
                <span className="li-sub">
                  Used {p.uses} time{p.uses === 1 ? '' : 's'}
                  {p.max_uses !== null ? ` of ${p.max_uses}` : ''} · {money(p.sales)} in sales
                </span>
                <span className="li-tags">{p.active ? <Pill tone="good">On</Pill> : <Pill tone="muted">Off</Pill>}</span>
              </span>
              <I.next />
            </button>
          </li>
        ))}
      </ul>
      {editing && (
        <PromoSheet
          promo={editing === 'new' ? null : editing}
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

function PromoSheet({ promo, onClose, onSaved }: { promo: Promo | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(promo?.code ?? '');
  const [kind, setKind] = useState<'percent' | 'fixed'>(promo?.kind ?? 'percent');
  const [value, setValue] = useState<number | null>(promo?.value ?? 10);
  const [label, setLabel] = useState(promo?.label ?? '');
  const [maxUses, setMaxUses] = useState(promo?.max_uses?.toString() ?? '');
  const [minTotal, setMinTotal] = useState<number | null>(promo?.min_total ?? null);
  const [endsOn, setEndsOn] = useState(promo?.ends_at?.slice(0, 10) ?? '');
  const [active, setActive] = useState(promo?.active ?? true);
  const { busy, run } = useAction();

  const save = () =>
    run(async () => {
      const body = { code, kind, value, label, maxUses: maxUses || null, minTotal, endsOn: endsOn || null, startsOn: promo?.starts_at?.slice(0, 10) ?? null, active };
      if (promo) await api(`/admin/promos/${encodeURIComponent(promo.code)}`, { method: 'PATCH', body });
      else await api('/admin/promos', { body });
      onSaved();
    }, promo ? 'Code saved' : 'Code created');

  return (
    <Sheet title={promo ? `Code ${promo.code}` : 'New discount code'} onClose={onClose}>
      {!promo && (
        <Field label="The code" id="pc-code" hint="Short and easy to type, e.g. AMA10 or XMAS50.">
          <input id="pc-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} autoCapitalize="characters" />
        </Field>
      )}
      <div className="field">
        <span className="field-label">Discount type</span>
        <Choice
          label="Discount type"
          options={[
            { id: 'percent', label: 'Percent off' },
            { id: 'fixed', label: 'Cedis off' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </div>
      <Field label={kind === 'percent' ? 'How many percent off?' : 'How many cedis off?'} id="pc-value">
        {kind === 'percent' ? (
          <input id="pc-value" inputMode="numeric" value={value ?? ''} onChange={(e) => setValue(e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null)} />
        ) : (
          <MoneyInput id="pc-value" value={value} onChange={setValue} allowEmpty />
        )}
      </Field>
      <Field label="Who is it for? (optional)" id="pc-label" hint="Just a note for you, e.g. “Ama’s Instagram”.">
        <input id="pc-label" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label="Stop after this many uses (optional)" id="pc-max">
        <input id="pc-max" inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ''))} placeholder="No limit" />
      </Field>
      <Field label="Smallest order it works on (optional)" id="pc-min">
        <MoneyInput id="pc-min" value={minTotal} onChange={setMinTotal} allowEmpty placeholder="Any amount" />
      </Field>
      <Field label="Last day it works (optional)" id="pc-end">
        <input id="pc-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
      </Field>
      <Toggle label="Code is switched on" checked={active} onChange={setActive} />
      <Card tone="plain">
        <p className="hint">Codes only work on the website once online ordering is switched on.</p>
      </Card>
      <Btn block busy={busy} onClick={save}>
        {promo ? 'Save code' : 'Create code'}
      </Btn>
    </Sheet>
  );
}
