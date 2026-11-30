import { useEffect, useState } from 'react';
import { api, useLoad, type Integrations, type Me, type ShopSettings, type Zone } from '../api';
import { Btn, Card, ErrorBox, Field, I, Loading, MoneyInput, Pill, Screen, Toggle, phoneDisplay, useAction } from '../ui';

/** "2026-11-28T00:00:00Z" <-> the date + time inputs (Ghana time = UTC). */
const splitEnd = (iso: string) => ({ date: iso.slice(0, 10), time: iso.slice(11, 16) || '00:00' });

export function Settings({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad<{ settings: ShopSettings; integrations: Integrations }>('/admin/settings');
  const [s, setS] = useState<ShopSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newAlert, setNewAlert] = useState('');
  const { busy, run } = useAction();

  useEffect(() => {
    if (data) {
      setS(data.settings);
      setDirty(false);
    }
  }, [data]);

  const set = <K extends keyof ShopSettings>(k: K, v: ShopSettings[K]) => {
    setS((x) => (x ? { ...x, [k]: v } : x));
    setDirty(true);
  };
  const setZone = (i: number, patch: Partial<Zone>) => set('zones', s!.zones.map((z, j) => (j === i ? { ...z, ...patch } : z)));

  if (me.role !== 'owner')
    return (
      <Screen title="Shop settings" backTo="more">
        <p>Only the owner can change shop settings.</p>
      </Screen>
    );
  if (loading && !s) return <Screen title="Shop settings" backTo="more"><Loading /></Screen>;
  if (error && !s) return <Screen title="Shop settings" backTo="more"><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (!s || !data) return null;
  const end = splitEnd(s.offerEndsAt);
  const integ = data.integrations;

  return (
    <Screen title="Shop settings" backTo="more">
      <Card title="Contact">
        <Field label="Shop WhatsApp number" id="s-wa" hint="Website orders are sent to this number.">
          <input id="s-wa" type="tel" inputMode="tel" value={s.whatsappDisplay} onChange={(e) => set('whatsappDisplay', e.target.value)} />
        </Field>
      </Card>

      <Card title="Black Friday combo">
        <Field label="Combo price" id="s-combo">
          <MoneyInput id="s-combo" value={s.comboPrice} onChange={(v) => set('comboPrice', v ?? 0)} />
        </Field>
        <div className="two">
          <Field label="Offer ends on" id="s-end-d">
            <input id="s-end-d" type="date" value={end.date} onChange={(e) => set('offerEndsAt', `${e.target.value}T${end.time}:00Z`)} />
          </Field>
          <Field label="At" id="s-end-t">
            <input id="s-end-t" type="time" value={end.time} onChange={(e) => set('offerEndsAt', `${end.date}T${e.target.value}:00Z`)} />
          </Field>
        </div>
        <Field label="How the end date is written on the website" id="s-end-l">
          <input id="s-end-l" value={s.offerEndsLabel} onChange={(e) => set('offerEndsLabel', e.target.value)} />
        </Field>
      </Card>

      <Card title="Delivery areas and fees" hint="Leave the fee empty for places where you agree the fee on WhatsApp.">
        {s.zones.map((z, i) => (
          <div className="zone-edit" key={i}>
            <Field label="Area name" id={`z-${i}-l`}>
              <input id={`z-${i}-l`} value={z.label} onChange={(e) => setZone(i, { label: e.target.value })} />
            </Field>
            <Field label="Places it covers" id={`z-${i}-a`}>
              <input id={`z-${i}-a`} value={z.areas} onChange={(e) => setZone(i, { areas: e.target.value })} />
            </Field>
            <Field label="Delivery fee" id={`z-${i}-f`}>
              <MoneyInput id={`z-${i}-f`} value={z.fee} onChange={(v) => setZone(i, { fee: v })} allowEmpty placeholder="Agree on WhatsApp" />
            </Field>
            {s.zones.length > 1 && (
              <button type="button" className="text-link danger" onClick={() => set('zones', s.zones.filter((_, j) => j !== i))}>
                Remove this area
              </button>
            )}
          </div>
        ))}
        <Btn kind="secondary" small onClick={() => set('zones', [...s.zones, { id: '', label: '', areas: '', fee: null }])}>
          <I.plus size={18} /> Add an area
        </Btn>
      </Card>

      <Card title="Alerts to you" hint="These numbers get a text for every new order and when stock runs low.">
        <ul className="chips-list">
          {s.alertPhones.map((p) => (
            <li key={p}>
              {phoneDisplay(p)}
              <button type="button" aria-label={`Remove ${p}`} onClick={() => set('alertPhones', s.alertPhones.filter((x) => x !== p))}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="inline-add">
          <input type="tel" inputMode="tel" placeholder="024 123 4567" value={newAlert} onChange={(e) => setNewAlert(e.target.value)} aria-label="Phone number for alerts" />
          <Btn
            kind="secondary"
            small
            disabled={newAlert.replace(/\D/g, '').length < 9}
            onClick={() => {
              const d = newAlert.replace(/\D/g, '').replace(/^233/, '0');
              set('alertPhones', [...s.alertPhones, d.length === 9 ? '0' + d : d]);
              setNewAlert('');
            }}
          >
            Add
          </Btn>
        </div>
        <Field label="Warn me when stock falls to" id="s-low" hint="Used for new products. You can change it per product.">
          <input id="s-low" inputMode="numeric" value={s.lowStockDefault} onChange={(e) => set('lowStockDefault', Number(e.target.value.replace(/\D/g, '') || 0))} />
        </Field>
      </Card>

      <Card title="Customers">
        <Toggle label="Text customers about their order" hint="When it’s confirmed, on the way and delivered." checked={s.smsUpdates} onChange={(v) => set('smsUpdates', v)} />
        <Toggle
          label="Let customers pay online"
          hint={integ.paystack ? 'Mobile Money and card, through Paystack. Pay on delivery stays available.' : 'Needs a Paystack account first (see below).'}
          checked={s.payNowEnabled}
          onChange={(v) => set('payNowEnabled', v)}
        />
        <Field label="Deposit for areas without a fixed fee (optional)" id="s-dep" hint="Ask customers outside your fixed areas to pay this much online before you send the order.">
          <MoneyInput id="s-dep" value={s.depositOutsideFixedZones} onChange={(v) => set('depositOutsideFixedZones', v)} allowEmpty placeholder="No deposit" />
        </Field>
      </Card>

      <Card title="Connected services" hint="Your developer sets these up. They show here so you know what’s working.">
        <ul className="status-list">
          <li>
            <span>Text messages (Arkesel)</span>
            {integ.sms ? <Pill tone="good">Working · {integ.smsSender}</Pill> : <Pill tone="muted">Not set up</Pill>}
          </li>
          <li>
            <span>Online payments (Paystack)</span>
            {integ.paystack ? <Pill tone={integ.paystackMode === 'live' ? 'good' : 'warn'}>{integ.paystackMode === 'live' ? 'Working' : 'Test mode'}</Pill> : <Pill tone="muted">Not set up</Pill>}
          </li>
          <li>
            <span>Facebook &amp; Instagram ad tracking</span>
            {integ.meta ? <Pill tone="good">Working</Pill> : <Pill tone="muted">Not set up</Pill>}
          </li>
        </ul>
      </Card>

      {dirty && (
      <div className="save-bar">
        <Btn
          block
          busy={busy}
          onClick={() =>
            run(async () => {
              const r = await api<{ settings: ShopSettings }>('/admin/settings', { method: 'PUT', body: s });
              setS(r.settings);
              setDirty(false);
            }, 'Settings saved')
          }
        >
          Save settings
        </Btn>
      </div>
      )}
    </Screen>
  );
}
