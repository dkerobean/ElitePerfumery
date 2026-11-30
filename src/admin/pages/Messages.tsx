import { useState } from 'react';
import { api, useLoad, type Me } from '../api';
import { Btn, Card, ErrorBox, Loading, Pill, Screen, Sheet, useAction, when, phoneDisplay } from '../ui';

interface Data {
  messages: { id: number; channel: string; recipient: string; body: string; purpose: string; status: string; detail: string | null; createdAt: string; orderRef: string | null; orderId: number | null }[];
  broadcasts: { id: number; body: string; recipients: number; createdAt: string; byName: string | null }[];
  audience: number;
  waitlist: { productId: string; name: string; line: string | null; waiting: number }[];
  sms: boolean;
}

const STATUS: Record<string, { word: string; tone: 'good' | 'bad' | 'muted' | 'info' }> = {
  sent: { word: 'Sent', tone: 'good' },
  failed: { word: 'Failed', tone: 'bad' },
  skipped: { word: 'Not sent', tone: 'muted' },
  queued: { word: 'Sending', tone: 'info' },
};

const PURPOSE: Record<string, string> = {
  'new order alert': 'New order alert to shop',
  'order confirmed': 'Order confirmed',
  'on the way': 'On the way',
  delivered: 'Delivered',
  'back in stock': 'Back in stock',
  'payment received': 'Payment received',
  'low stock alert': 'Low stock alert',
  offer: 'Offer',
  purchase: 'Sale reported to Meta ads',
  test: 'Test',
};

export function Messages({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad<Data>('/admin/messages', 30_000);
  const [compose, setCompose] = useState(false);

  return (
    <Screen title="Text messages" backTo="more">
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <>
          {!data.sms && (
            <Card tone="warn" title="Texts are not switched on yet">
              <p className="hint">Everything is recorded below, but nothing is actually sent until your developer connects an SMS account (Arkesel).</p>
            </Card>
          )}

          {me.role === 'owner' && (
            <Card title="Send an offer" hint={`${data.audience} customer${data.audience === 1 ? ' has' : 's have'} agreed to receive offers by text.`}>
              <Btn block disabled={data.audience === 0} onClick={() => setCompose(true)}>
                Write an offer
              </Btn>
            </Card>
          )}

          {data.waitlist.length > 0 && (
            <Card title="Waiting for restock" hint="These customers asked to be told when a sold-out product is back. They get a text automatically when you add stock.">
              <ul className="rank">
                {data.waitlist.map((w) => (
                  <li key={w.productId}>
                    <a href={`#/products/${w.productId}`}>{[w.line, w.name].filter(Boolean).join(' ')}</a>
                    <span>{w.waiting} waiting</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <h2 className="section-title">Recent texts</h2>
          {data.messages.length === 0 && <p className="hint">No texts yet. They’re sent automatically as orders move along.</p>}
          <ul className="msg-list">
            {data.messages.map((m) => (
              <li key={m.id}>
                <div className="msg-top">
                  <strong>{PURPOSE[m.purpose] ?? m.purpose}</strong>
                  <Pill tone={STATUS[m.status]?.tone ?? 'muted'}>{STATUS[m.status]?.word ?? m.status}</Pill>
                </div>
                <p className="msg-body">{m.body}</p>
                <p className="hint">
                  {m.channel === 'sms' ? `To ${phoneDisplay(m.recipient)}` : m.recipient} · {when(m.createdAt)}
                  {m.orderRef && (
                    <>
                      {' · '}
                      <a href={`#/orders/${m.orderId}`}>{m.orderRef}</a>
                    </>
                  )}
                </p>
                {m.status === 'failed' && m.detail && <p className="hint error-text">{m.detail}</p>}
              </li>
            ))}
          </ul>

          {compose && (
            <Compose
              audience={data.audience}
              onClose={() => setCompose(false)}
              onSent={() => {
                setCompose(false);
                void reload();
              }}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function Compose({ audience, onClose, onSent }: { audience: number; onClose: () => void; onSent: () => void }) {
  const [text, setText] = useState('');
  const [sure, setSure] = useState(false);
  const { busy, run } = useAction();
  const parts = Math.max(1, Math.ceil((text.length + 60) / 153));
  return (
    <Sheet title="Send an offer" onClose={onClose}>
      <label className="field" htmlFor="offer-text">
        <span className="field-label">Your message</span>
        <textarea
          id="offer-text"
          rows={5}
          maxLength={400}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSure(false);
          }}
          placeholder="e.g. New arrivals at Elite Perfumery: Lattafa Asad Bourbon and Fakhar Gold, GH₵380 each. Order on WhatsApp 024 685 0861."
        />
        <span className="hint">
          {text.length}/400 · about {parts} text{parts === 1 ? '' : 's'} per person. A line telling people how to stop these texts is added for you.
        </span>
      </label>
      {!sure ? (
        <Btn block disabled={text.trim().length < 5} onClick={() => setSure(true)}>
          Next: check and send
        </Btn>
      ) : (
        <>
          <Card tone="warn">
            <p>
              This sends your message to <strong>{audience}</strong> customer{audience === 1 ? '' : 's'}. It can’t be taken back.
            </p>
          </Card>
          <Btn
            block
            busy={busy}
            onClick={() =>
              run(async () => {
                const r = await api<{ sent: number }>('/admin/broadcasts', { body: { body: text } });
                onSent();
                return r;
              }, 'Offer sent')
            }
          >
            Send to {audience} customer{audience === 1 ? '' : 's'}
          </Btn>
        </>
      )}
    </Sheet>
  );
}
