import { BRAND, DEALS, OFFER, money, type DealId } from '../config';
import { live } from './live';

/** Delivery details: shared by the Combo builder and the shop bag. */
export interface Delivery {
  zone: string | null;
  area: string;
  phone: string;
  name: string;
  /** Agreed to get offers by text (only asked when the backend is on). */
  marketingOptIn?: boolean;
}

export const EMPTY_DELIVERY: Delivery = { zone: null, area: '', phone: '', name: '' };

/** A discount code the backend accepted. */
export interface Promo {
  code: string;
  discount: number;
}

/** The Combo checkout asks for delivery details only; it's always one box (more can be agreed on chat). */
export interface Order extends Delivery {
  deal: DealId;
  promo?: Promo | null;
}

export const EMPTY_ORDER: Order = {
  deal: 'one',
  zone: null,
  area: '',
  phone: '',
  name: '',
};

export function summarize(o: Order) {
  const base = DEALS.find((d) => d.id === o.deal) ?? DEALS[0];
  const deal = { ...base, price: live().comboPrice * base.boxes };
  const zone = zoneOf(o.zone);
  const fee = zone?.fee ?? null;
  const discount = o.promo?.discount ?? 0;
  const total = deal.price - discount + (fee ?? 0);
  return { deal, zone, fee, discount, total, feeKnown: fee !== null };
}

/* ---------- Phone ---------- */

/**
 * Normalises Ghana numbers to local 10-digit form (0XXXXXXXXX).
 * Accepts 024 123 4567, 0241234567, +233 24 123 4567, 233241234567, 241234567.
 * Returns null when it isn't a valid Ghana mobile/landline number.
 */
export function normalizePhone(raw: string): string | null {
  let d = (raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00233')) d = d.slice(5);
  else if (d.startsWith('233')) d = d.slice(3);
  if (d.length === 9) d = '0' + d;
  return /^0[235]\d{8}$/.test(d) ? d : null;
}

export const formatPhone = (local: string) => `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;

/* ---------- Validation ---------- */

export type FieldError = Partial<Record<'zone' | 'area' | 'phone', string>>;

export function validate(o: Delivery): FieldError {
  const e: FieldError = {};
  if (!o.zone) e.zone = 'Choose where we should deliver.';
  if (o.area.trim().length < 3)
    e.area = o.zone === 'elsewhere' ? 'Enter your town and a landmark.' : 'Enter your area and a nearby landmark.';
  if (!o.phone.trim()) e.phone = 'Enter a number the rider can call.';
  else if (!normalizePhone(o.phone)) e.phone = 'Enter a valid Ghana number, e.g. 024 123 4567.';
  return e;
}

export const isComplete = (o: Delivery) => Object.keys(validate(o)).length === 0;

/* ---------- WhatsApp message ---------- */

/** Short reference so the shop can match chats to ad traffic. */
export function makeRef() {
  return `EP-${Math.floor(1000 + Math.random() * 9000)}`;
}

export const zoneOf = (id: string | null) => live().zones.find((z) => z.id === id) ?? null;

/** The shared DELIVERY DETAILS block used in every WhatsApp order. */
export function deliveryLines(d: Delivery) {
  const phone = normalizePhone(d.phone);
  return [
    `*DELIVERY DETAILS*`,
    `• Name: ${d.name.trim() || 'Not given'}`,
    `• Phone: ${phone ? formatPhone(phone) : d.phone.trim() || 'Not given'}`,
    `• Zone: ${zoneOf(d.zone)?.label ?? 'Not chosen'}`,
    `• Location: ${d.area.trim() || 'Not given'}`,
  ];
}

/**
 * Builds the pre-filled WhatsApp message. Uses WhatsApp formatting
 * (*bold*) so it arrives as a clean, scannable order form.
 */
export function orderMessage(o: Order, ref: string) {
  const s = summarize(o);
  const boxes = s.deal.boxes;

  const lines = [
    `*NEW ORDER: ${OFFER.name.toUpperCase()}*`,
    `Ref: ${ref}`,
    ``,
    `*ORDER*`,
    `• Item: ${boxes} × Combo Box (8 items${boxes > 1 ? ' each' : ''})`,
    ``,
    ...deliveryLines(o),
    ``,
    `*PAYMENT (pay on delivery)*`,
    `• Items: ${money(s.deal.price)}`,
    ...(o.promo ? [`• Discount (${o.promo.code}): -${money(o.promo.discount)}`] : []),
    `• Delivery: ${s.zone ? (s.feeKnown ? money(s.fee!) : 'To be confirmed') : 'To be confirmed'}`,
    s.feeKnown
      ? `• *Total: ${money(s.total)}*`
      : `• *Total: ${money(s.deal.price - s.discount)} + delivery fee*`,
    ``,
    s.feeKnown
      ? `Please confirm my order and delivery time. Thank you!`
      : `Please confirm the delivery fee to my location and my delivery time. Thank you!`,
  ];
  return lines.join('\n');
}

export function waLink(text: string) {
  return `https://wa.me/${BRAND.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

/**
 * Opens WhatsApp. On phones we navigate in the same tab: Instagram/Facebook
 * in-app browsers (where ad traffic lands) often block or mishandle new tabs,
 * while a same-tab wa.me link hands off to the WhatsApp app reliably.
 */
export function openWhatsApp(url: string, e?: { preventDefault: () => void }) {
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (!touch) return; // desktop: let the <a target="_blank"> open WhatsApp Web
  e?.preventDefault();
  window.location.href = url;
}

export const QUICK_MESSAGE = `Hello ${BRAND.name}, I saw the ${OFFER.name} (all 8 items for ${money(OFFER.unitPrice)}) and I'd like to order.`;

/** Fires Meta Pixel / GA4 events if those snippets are installed in index.html. */
export function track(event: 'Lead' | 'InitiateCheckout' | 'ViewContent', value?: number) {
  const w = window as unknown as {
    fbq?: (...a: unknown[]) => void;
    gtag?: (...a: unknown[]) => void;
  };
  try {
    w.fbq?.('track', event, value ? { value, currency: 'GHS' } : undefined);
    // GA4's own event names, so they show up in its standard reports
    const ga = { Lead: 'generate_lead', InitiateCheckout: 'begin_checkout', ViewContent: 'view_item' }[event];
    w.gtag?.('event', ga, value ? { value, currency: 'GHS' } : {});
  } catch {
    /* analytics must never block the order */
  }
}
