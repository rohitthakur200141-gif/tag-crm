import { query } from '@/lib/db';
import { applyPayment, settles, validWebhookSignature } from '@/lib/billing';
import { tooMany } from '@/lib/tokens';

// Razorpay tells us here when money is taken, even if the customer closed the page (Razorpay Dashboard →
// Account & Settings → Webhooks; events payment.captured and order.paid; secret = RAZORPAY_WEBHOOK_SECRET).
// Anything but a 2xx answer makes Razorpay try again later, so only answer ok once the plan has started.
export async function POST(request) {
  if (tooMany(request, 'razorpay', 300)) return Response.json({ error: 'Too many requests.' }, { status: 429 });
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) return Response.json({ error: 'Set RAZORPAY_WEBHOOK_SECRET to use this.' }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 500_000) return Response.json({ error: 'Too large.' }, { status: 413 });
  if (!validWebhookSignature(raw, request.headers.get('x-razorpay-signature'))) return Response.json({ error: 'Signature does not match.' }, { status: 401 });
  try {
    const event = JSON.parse(raw);
    if (!['payment.captured', 'order.paid'].includes(event?.event)) return Response.json({ ok: true, ignored: true });
    const paid = event.payload?.payment?.entity;
    const { rows: [order] } = await query(`SELECT * FROM payments WHERE provider_order_id = $1 AND provider = 'razorpay'`, [String(paid?.order_id ?? '')]);
    // Not one of ours (the same Razorpay account may sell other things).
    if (!order) return Response.json({ ok: true, ignored: true });
    if (!settles(order, paid)) {
      console.error('razorpay webhook: payment does not match its order', order.provider_order_id, paid?.id, paid?.amount, paid?.currency, paid?.status);
      return Response.json({ ok: true, ignored: true });
    }
    const r = await applyPayment(order.provider_order_id, paid.id, 'webhook');
    return Response.json({ ok: true, applied: Boolean(r.applied) });
  } catch (e) {
    console.error('razorpay webhook', e);
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
