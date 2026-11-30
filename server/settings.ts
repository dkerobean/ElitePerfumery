/** Shop settings the owner can change from the dashboard (Settings page). */
import { BRAND, OFFER, ZONES } from '../src/config';
import { get, run } from './db';

export interface Zone {
  id: string;
  label: string;
  areas: string;
  fee: number | null; // null = agreed on WhatsApp
}

export interface ShopSettings {
  whatsappNumber: string; // international format, no "+"
  whatsappDisplay: string;
  comboName: string;
  comboPrice: number;
  offerEndsAt: string;
  offerEndsLabel: string;
  zones: Zone[];
  /** Phones that get an SMS for every new order. */
  alertPhones: string[];
  /** Text customers when their order is confirmed, on the way and delivered. */
  smsUpdates: boolean;
  /** Offer "Pay now with Mobile Money or card" at checkout (needs Paystack keys). */
  payNowEnabled: boolean;
  /** Ask for this deposit (GH₵) before sending orders to zones without a fixed fee. null = no deposit. */
  depositOutsideFixedZones: number | null;
  lowStockDefault: number;
}

export const DEFAULT_SETTINGS: ShopSettings = {
  whatsappNumber: BRAND.whatsappNumber,
  whatsappDisplay: BRAND.whatsappDisplay,
  comboName: OFFER.name,
  comboPrice: OFFER.unitPrice,
  offerEndsAt: OFFER.endsAt,
  offerEndsLabel: OFFER.endsLabel,
  zones: ZONES.map((z) => ({ ...z })),
  alertPhones: [],
  smsUpdates: true,
  payNowEnabled: true,
  depositOutsideFixedZones: null,
  lowStockDefault: 2,
};

export function getSettings(): ShopSettings {
  const row = get<{ value: string }>(`SELECT value FROM settings WHERE key = 'shop'`);
  return { ...DEFAULT_SETTINGS, ...(row ? (JSON.parse(row.value) as Partial<ShopSettings>) : {}) };
}

export function saveSettings(s: ShopSettings) {
  run(
    `INSERT INTO settings (key, value) VALUES ('shop', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify(s)
  );
}

/** Which outside services have keys in the server environment. Keys never go in the database. */
export const integrations = () => ({
  sms: !!process.env.ARKESEL_API_KEY,
  smsSender: process.env.SMS_SENDER_ID ?? 'ElitePerf',
  paystack: !!process.env.PAYSTACK_SECRET_KEY,
  paystackMode: process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_live_') ? 'live' : 'test',
  meta: !!(process.env.META_PIXEL_ID && process.env.META_ACCESS_TOKEN),
});

export const payNowAvailable = () => getSettings().payNowEnabled && integrations().paystack;
