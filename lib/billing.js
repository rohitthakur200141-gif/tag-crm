import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { query, transaction } from './db';
import { PLANS, periodText } from './plans';
import { audit } from './audit';
import { buttonEmail, sendEmail } from './email';
import { cashfreeConfigured, cashfreePaid, cashfreeProvider } from './cashfree';

// Plans are paid through Cashfree (lib/cashfree.js) or Razorpay (below). With keys for both, new payments use Cashfree.
export const gateway = () => (cashfreeConfigured() ? 'cashfree' : razorpayConfigured() ? 'razorpay' : null);

// Razorpay (India). Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to take real payments.
// Without keys, development (or PAYMENTS_TEST_MODE=1, for demo servers) runs a test checkout that charges nothing.
export const razorpayConfigured = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
export const testCheckoutAllowed = () =>
  !gateway() && (process.env.NODE_ENV !== 'production' || process.env.PAYMENTS_TEST_MODE === '1');

// RAZORPAY_API_URL is only for tests with a pretend Razorpay.
async function razorpay(path, body) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch((process.env.RAZORPAY_API_URL || 'https://api.razorpay.com') + '/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Basic ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body ? 15000 : 6000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Razorpay ${path.split('/')[1]} failed: ${data?.error?.description ?? response.status}`);
  return data;
}

export async function createRazorpayOrder({ paise, receipt, notes }) {
  const data = await razorpay('/orders', { amount: paise, currency: 'INR', receipt, notes });
  if (!data.id) throw new Error('Razorpay order failed: no order id');
  return data;
}

// Razorpay signs order_id|payment_id with the key secret.
export function validRazorpaySignature(orderId, paymentId, signature) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

// Razorpay signs the exact text of each webhook with RAZORPAY_WEBHOOK_SECRET.
export function validWebhookSignature(raw, signature) {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

// ---------- starting the plan ----------
// A paid order can reach us three ways: the customer's browser, the payment company's webhook, and our own check. They may
// arrive together or twice, so this is the only place a plan starts, and the locked payment row makes it happen once.
// The caller must already have proof that this order was paid.
// Returns { applied: true, payment } the first time, { already: true } after that, or { missing: true }.
export async function applyPayment(orderId, paymentId, via) {
  const result = await transaction(async q => {
    const { rows: [payment] } = await q('SELECT * FROM payments WHERE provider_order_id = $1 FOR UPDATE', [orderId]);
    if (!payment) return { missing: true };
    if (payment.status === 'paid') return { already: true };
    await q(`UPDATE payments SET status = 'paid', provider_payment_id = $2, paid_at = now(), via = $3 WHERE id = $1`, [payment.id, paymentId || null, via]);
    // Renewing the same plan extends from the current end date; switching plans starts now.
    await q(
      `UPDATE companies
          SET plan_expires_at = (CASE WHEN plan = $2 AND plan_expires_at > now() THEN plan_expires_at ELSE now() END) + $4::interval,
              plan = $2, seats = $3, grace_until = NULL, trial_started_at = COALESCE(trial_started_at, now())
        WHERE id = $1`,
      [payment.company_id, payment.plan, payment.seats, periodText(payment.period)],
    );
    return { applied: true, payment };
  });
  if (result.applied) {
    const p = result.payment;
    const { rows: [u] } = await query('SELECT id, name, email FROM users WHERE id = $1', [p.user_id]);
    const what = `${PLANS[p.plan]?.name ?? p.plan}, ${p.seats} user${p.seats === 1 ? '' : 's'}, ${periodText(p.period)}`;
    await audit({ companyId: p.company_id, id: u?.id, name: u?.name }, 'billing.paid', `${what}, ₹${(p.amount_paise / 100).toLocaleString('en-IN')} (${paymentId || 'test'}, ${via})`);
    // Nobody was watching the screen, so tell whoever paid that it worked.
    if (via !== 'browser' && u?.email) await tellPayer(u, p, what).catch(e => console.error('payment email', e));
  }
  return result;
}

async function tellPayer(user, payment, what) {
  const base = process.env.APP_URL?.replace(/\/+$/, '');
  if (!base) return;
  const { html, text } = buttonEmail({
    heading: 'Your plan is active',
    intro: `Hi ${user.name.split(' ')[0]}, we received your payment of ₹${(payment.amount_paise / 100).toLocaleString('en-IN')}. Your TAG CRM plan is on: ${what}.`,
    button: 'Open TAG CRM', url: `${base}/billing`,
    outro: payment.mandate_id
      ? 'This was your auto-pay. We’ll email you before the next payment, and you can cancel any time in Plan & billing.'
      : 'You don’t need to pay again. If anything looks wrong, reply to this email with your company name.',
  });
  await sendEmail({ to: user.email, subject: 'Payment received: your TAG CRM plan is active', html, text });
}

// Whether a payment from Razorpay really settles this order: the money was taken, in full, in rupees.
export const settles = (order, p) => p?.status === 'captured' && p.order_id === order.provider_order_id
  && Number(p.amount) === order.amount_paise && p.currency === 'INR';

// Asks Cashfree or Razorpay about orders we never heard back on, and starts the plan for any that were paid. Covers a webhook that
// isn't set up or didn't arrive. Every order is asked about for 7 days: at first every minute or two, then less often.
// companyId: only that company's (when its billing page opens), without waiting for the next turn.
export async function catchUpPayments({ companyId = null } = {}) {
  const providers = [cashfreeConfigured() && cashfreeProvider(), razorpayConfigured() && 'razorpay'].filter(Boolean);
  if (!providers.length) return 0;
  const { rows: orders } = await query(
    `UPDATE payments SET checked_at = now(), checks = checks + 1
      WHERE id IN (SELECT id FROM payments
                    WHERE status = 'created' AND provider = ANY($3::text[]) AND created_at > now() - interval '7 days'
                      AND ($1::uuid IS NULL OR company_id = $1)
                      AND (checked_at IS NULL OR checked_at < now() - CASE WHEN $1::uuid IS NULL THEN make_interval(mins => LEAST(360, (2 ^ LEAST(checks, 9))::int)) ELSE interval '5 seconds' END)
                    ORDER BY created_at DESC LIMIT $2 FOR UPDATE SKIP LOCKED)
      RETURNING *`, [companyId, companyId ? 5 : 20, providers]);
  let started = 0;
  await Promise.all(orders.map(async order => {
    try {
      const paid = order.provider === 'razorpay'
        ? ((await razorpay(`/orders/${encodeURIComponent(order.provider_order_id)}/payments`)).items ?? []).find(p => settles(order, p))?.id
        : await cashfreePaid(order);
      if (paid && (await applyPayment(order.provider_order_id, paid, 'check')).applied) started++;
    } catch (e) { console.error('payment check', order.provider_order_id, e.message); }
  }));
  return started;
}
