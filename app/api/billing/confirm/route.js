import { query } from '@/lib/db';
import { applyPayment, testCheckoutAllowed, validRazorpaySignature } from '@/lib/billing';
import { route, json, fail, readBody, text } from '@/lib/api';

// POST { orderId, paymentId?, signature? } after checkout. Verifies the payment, then applies the plan once.
// If the browser never gets here, the webhook (/api/hooks/razorpay) or our own check starts the plan instead.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const orderId = text(body?.orderId, 100);
  const paymentId = text(body?.paymentId, 100);
  const { rows: [payment] } = await query('SELECT provider, status FROM payments WHERE provider_order_id = $1 AND company_id = $2', [orderId, user.companyId]);
  if (!payment) return fail('Payment not found.', 404);
  if (payment.status === 'paid') return json({ ok: true });
  if (payment.provider === 'razorpay') {
    if (!validRazorpaySignature(orderId, paymentId, body?.signature)) return fail('We could not verify this payment. If money was taken, contact us with the payment ID.', 400);
  } else if (!(payment.provider === 'test' && testCheckoutAllowed())) {
    return fail('Test payments are not accepted here.', 400);
  }
  await applyPayment(orderId, paymentId, 'browser');
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
