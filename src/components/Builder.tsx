import { useState } from 'react';
import { money } from '../config';
import {
  isComplete,
  openWhatsApp,
  orderMessage,
  summarize,
  track,
  validate,
  waLink,
  type Order,
} from '../lib/order';
import { WhatsAppIcon } from './Icons';
import { DeliveryForm, focusFirstError } from './DeliveryForm';

interface Props {
  order: Order;
  setOrder: (fn: (o: Order) => Order) => void;
  orderRef: string;
}

/**
 * The Combo checkout: delivery details only. One box per order; scent requests and
 * extra boxes are handled in the WhatsApp chat.
 */
export function Builder({ order, setOrder, orderRef }: Props) {
  const [sent, setSent] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [started, setStarted] = useState(false);
  const s = summarize(order);
  const message = orderMessage(order, orderRef);
  const errors = validate(order);
  const ready = isComplete(order);

  const submit = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!ready) {
      e.preventDefault();
      setShowErrors(true);
      focusFirstError(errors);
      return;
    }
    setSent(true);
    track('Lead', s.total);
    openWhatsApp(waLink(message), e);
  };

  return (
    <section className="section builder" id="build">
      <div className="wrap builder-grid">
        <header className="sec-head builder-head" data-reveal>
          <p className="eyebrow">Order in 30 seconds</p>
          <h2 className="sec-title">
            Where should we deliver?
            <br />
            <em>That’s all we need.</em>
          </h2>
          <p className="sec-sub">
            Add your delivery details and WhatsApp opens with your order and total already typed
            out. Just press send.
          </p>
        </header>

        <div className="b-card" data-reveal>
          <div className="b-body">
            <div className="b-step">
              <DeliveryForm
                value={order}
                onChange={(patch) => {
                  if (!started) {
                    setStarted(true);
                    track('InitiateCheckout', s.deal.price);
                  }
                  setOrder((o) => ({ ...o, ...patch }));
                }}
                errors={errors}
                showErrors={showErrors}
                title="Your delivery details"
              />

              <div className="receipt">
                <div className="r-row">
                  <span>Combo Box (8 items)</span>
                  <span>{money(s.deal.price)}</span>
                </div>
                <div className="r-row">
                  <span>Delivery{s.zone ? ` · ${s.zone.label}` : ''}</span>
                  <span>{!s.zone ? 'Choose area' : s.fee !== null ? money(s.fee) : 'Confirmed on chat'}</span>
                </div>
                <div className="r-row r-total">
                  <span>{s.zone && !s.feeKnown ? 'Subtotal + delivery' : 'Pay on delivery'}</span>
                  <span>{money(s.zone && !s.feeKnown ? s.deal.price : s.total)}</span>
                </div>
              </div>

              <a
                className={`btn btn-wa btn-lg btn-block ${ready ? '' : 'is-pending'}`}
                href={waLink(message)}
                target="_blank"
                rel="noopener"
                onClick={submit}
              >
                <WhatsAppIcon size={20} />
                Claim deal on WhatsApp
              </a>
              <p className="b-assure" role="status">
                {sent
                  ? 'WhatsApp is opening with your order filled in. Just press send.'
                  : showErrors && !ready
                    ? 'Please fill in the highlighted details above.'
                    : 'Nothing to pay now. You pay the rider when your box arrives.'}
              </p>

              <details className="preview">
                <summary>Preview the order we’ll send</summary>
                <pre>{message.replace(/\*/g, '')}</pre>
              </details>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
