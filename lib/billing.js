import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Razorpay (India). Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to take real payments.
// Without keys, development (or PAYMENTS_TEST_MODE=1, for demo servers) runs a test checkout that charges nothing.
export const razorpayConfigured = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
export const testCheckoutAllowed = () =>
  !razorpayConfigured() && (process.env.NODE_ENV !== 'production' || process.env.PAYMENTS_TEST_MODE === '1');

export async function createRazorpayOrder({ paise, receipt, notes }) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    body: JSON.stringify({ amount: paise, currency: 'INR', receipt, notes }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) throw new Error(`Razorpay order failed: ${data?.error?.description ?? response.status}`);
  return data;
}

// Razorpay signs order_id|payment_id with the key secret.
export function validRazorpaySignature(orderId, paymentId, signature) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
