import { transaction } from '@/lib/db';
import { testCheckoutAllowed, validRazorpaySignature } from '@/lib/billing';
import { route, json, fail, readBody, text } from '@/lib/api';

// POST { orderId, paymentId?, signature? } after checkout. Verifies the payment, then applies the plan once.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const orderId = text(body?.orderId, 100);
  const paymentId = text(body?.paymentId, 100);

  const result = await transaction(async q => {
    const { rows: [payment] } = await q(
      'SELECT * FROM payments WHERE provider_order_id = $1 AND company_id = $2 FOR UPDATE',
      [orderId, user.companyId],
    );
    if (!payment) return { error: 'Payment not found.', status: 404 };
    if (payment.status === 'paid') return { ok: true };
    if (payment.provider === 'razorpay') {
      if (!validRazorpaySignature(orderId, paymentId, body?.signature)) return { error: 'We could not verify this payment. If money was taken, contact us with the payment ID.', status: 400 };
    } else if (!(payment.provider === 'test' && testCheckoutAllowed())) {
      return { error: 'Test payments are not accepted here.', status: 400 };
    }

    await q(`UPDATE payments SET status = 'paid', provider_payment_id = $2, paid_at = now() WHERE id = $1`, [payment.id, paymentId || null]);
    // Renewing the same plan extends from the current end date; switching plans starts now.
    const length = payment.period === 'year' ? '1 year' : '1 month';
    await q(
      `UPDATE companies
          SET plan_expires_at = (CASE WHEN plan = $2 AND plan_expires_at > now() THEN plan_expires_at ELSE now() END) + $4::interval,
              plan = $2, seats = $3
        WHERE id = $1`,
      [user.companyId, payment.plan, payment.seats, length],
    );
    return { ok: true };
  });
  return result.error ? fail(result.error, result.status) : json({ ok: true });
}, { auth: 'admin', anyPlan: true });
