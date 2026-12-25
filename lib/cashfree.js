import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { emailConfigured } from './email';

// Cashfree Payments (India), API 2025-01-01. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY.
// Test keys (App ID starts with TEST, secret holds _test_) use Cashfree's sandbox, where no real money moves. Anyone can
// "pay" there with a public test card, so on a live server test keys count only while PAYMENTS_TEST_MODE=1.
const id = () => process.env.CASHFREE_APP_ID?.trim();
const secret = () => process.env.CASHFREE_SECRET_KEY?.trim();
export const cashfreeSandbox = () => /^TEST/i.test(id() ?? '') || /_test_/i.test(secret() ?? '');
export const cashfreeConfigured = () => Boolean(id() && secret())
  && (!cashfreeSandbox() || process.env.NODE_ENV !== 'production' || process.env.PAYMENTS_TEST_MODE === '1');
// Saved with each payment, so a sandbox order is never mistaken for a real one after the keys are changed.
export const cashfreeProvider = () => (cashfreeSandbox() ? 'cashfree-test' : 'cashfree');

// Auto-pay (Cashfree Subscriptions, see lib/autopay.js). Cashfree must switch this on for the account first, so it has its own
// setting, AUTOPAY=1. New companies then set up auto-pay to begin the free trial. It also needs email (we promise a reminder
// before every payment) and, on a live server, the every-minute cron (CRON_SECRET), or payments and reminders would be late.
let warned;
export function autopayOn() {
  if (process.env.AUTOPAY !== '1') return false;
  const live = process.env.NODE_ENV === 'production';
  const missing = !cashfreeConfigured() ? 'Cashfree keys' : live && !process.env.CRON_SECRET ? 'CRON_SECRET' : live && !emailConfigured() && process.env.EMAIL_LOG !== '1' ? 'email' : null;
  if (missing && !warned) { warned = true; console.error(`AUTOPAY=1 is ignored: ${missing} not set up.`); }
  return !missing;
}

// CASHFREE_API_URL is only for tests with a pretend Cashfree.
export async function cashfree(path, body) {
  const base = process.env.CASHFREE_API_URL || (cashfreeSandbox() ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg');
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-client-id': id(), 'x-client-secret': secret(), 'x-api-version': '2025-01-01', accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body ? 15000 : 6000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(`Cashfree ${path.split('/')[1]} failed: ${response.status} ${data?.message ?? ''}`), { code: data?.code });
  return data;
}

// Cashfree needs a phone number for every order. Indian mobiles go as 10 digits, others as +<country code>.
export function cashfreePhone(value) {
  const raw = String(value ?? '').trim(), digits = raw.replace(/\D/g, '');
  const indian = digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(indian)) return indian;
  return raw.startsWith('+') && !digits.startsWith('91') && digits.length >= 8 && digits.length <= 15 ? '+' + digits : null;
}

export async function createCashfreeOrder({ orderId, paise, user, phone, site, note }) {
  const data = await cashfree('/orders', {
    order_id: orderId, order_amount: paise / 100, order_currency: 'INR', order_note: note,
    order_expiry_time: new Date(Date.now() + 864e5).toISOString(),
    customer_details: { customer_id: user.id, customer_name: user.name, customer_email: user.email, customer_phone: phone },
    order_meta: {
      return_url: `${site}/billing?order={order_id}`,
      ...(site.startsWith('https://') ? { notify_url: `${site}/api/hooks/cashfree` } : {}),
    },
  });
  if (!data.payment_session_id) throw new Error('Cashfree order failed: no payment session');
  return data;
}

// Asks Cashfree whether this order (a payments row) was paid, in full, in rupees. Returns the payment id, or null.
export async function cashfreePaid(order) {
  const path = `/orders/${encodeURIComponent(order.provider_order_id)}`;
  const o = await cashfree(path);
  if (o.order_status !== 'PAID' || o.order_id !== order.provider_order_id || o.order_currency !== 'INR' || Math.round(Number(o.order_amount) * 100) !== order.amount_paise) return null;
  const list = await cashfree(path + '/payments');
  const paid = (Array.isArray(list) ? list : []).find(p => p.payment_status === 'SUCCESS');
  return String(paid?.cf_payment_id ?? o.cf_order_id);
}

// Cashfree signs timestamp + the exact text of each webhook with the secret key.
export function validCashfreeSignature(raw, timestamp, signature) {
  if (!secret() || !/^\d{10,16}$/.test(timestamp ?? '') || typeof signature !== 'string') return false;
  const expected = createHmac('sha256', secret()).update(timestamp + raw).digest();
  const given = Buffer.from(signature, 'base64');
  return given.length === expected.length && timingSafeEqual(expected, given);
}
