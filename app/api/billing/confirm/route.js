import { query } from '@/lib/db';
import { applyPayment, testCheckoutAllowed, validRazorpaySignature } from '@/lib/billing';
import { cashfreeConfigured, cashfreePaid, cashfreeProvider } from '@/lib/cashfree';
import { route, json, fail, readBody, text } from '@/lib/api';

// POST { orderId, paymentId?, signature? } after checkout. Verifies the payment, then applies the plan once.
// If the browser never gets here, the webhook (/api/hooks/cashfree or /razorpay) or our own check starts the plan instead.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const orderId = text(body?.orderId, 100);
  let paymentId = text(body?.paymentId, 100);
  const { rows: [payment] } = await query('SELECT provider, status, provider_order_id, amount_paise FROM payments WHERE provider_order_id = $1 AND company_id = $2', [orderId, user.companyId]);
  if (!payment) return fail('Payment not found.', 404);
  if (payment.status === 'paid') return json({ ok: true });
  if (payment.provider.startsWith('cashfree')) {
    if (!cashfreeConfigured() || payment.provider !== cashfreeProvider()) return fail('We could not check this payment. If money was taken, contact us with the order ID.', 400);
    // The browser only says "I'm back". Whether it was paid is asked from Cashfree.
    paymentId = await cashfreePaid(payment).catch(e => { console.error('cashfree confirm', e.message); return null; });
    if (!paymentId) return json({ ok: false, pending: true });
  } else if (payment.provider === 'razorpay') {
    if (!validRazorpaySignature(orderId, paymentId, body?.signature)) return fail('We could not verify this payment. If money was taken, contact us with the payment ID.', 400);
  } else if (!(payment.provider === 'test' && testCheckoutAllowed())) {
    return fail('Test payments are not accepted here.', 400);
  }
  await applyPayment(orderId, paymentId, 'browser');
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
