import { query } from '@/lib/db';
import { applyPayment } from '@/lib/billing';
import { autopayEvent } from '@/lib/autopay';
import { cashfreeConfigured, cashfreePaid, cashfreeProvider, validCashfreeSignature } from '@/lib/cashfree';
import { tooMany } from '@/lib/tokens';

// Cashfree tells us here when money is taken, even if the customer closed the page. The address goes with every order
// (notify_url), so nothing has to be set in their dashboard. The message only says "look at this order": whether it was
// paid is asked from Cashfree itself. Anything but a 2xx answer makes Cashfree try again later.
export async function POST(request) {
  if (tooMany(request, 'cashfree', 300)) return Response.json({ error: 'Too many requests.' }, { status: 429 });
  if (!cashfreeConfigured()) return Response.json({ error: 'Cashfree is not set up.' }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 500_000) return Response.json({ error: 'Too large.' }, { status: 413 });
  if (!validCashfreeSignature(raw, request.headers.get('x-webhook-timestamp'), request.headers.get('x-webhook-signature'))) return Response.json({ error: 'Signature does not match.' }, { status: 401 });
  try {
    const event = JSON.parse(raw);
    // Auto-pay messages (optional: added in Cashfree under Developers → Webhooks). Without them we ask Cashfree ourselves.
    if (String(event?.type).startsWith('SUBSCRIPTION_')) return Response.json({ ok: true, applied: await autopayEvent(event) });
    if (event?.type !== 'PAYMENT_SUCCESS_WEBHOOK') return Response.json({ ok: true, ignored: true });
    const { rows: [order] } = await query('SELECT * FROM payments WHERE provider_order_id = $1 AND provider = $2', [String(event.data?.order?.order_id ?? ''), cashfreeProvider()]);
    // Not one of ours (the same Cashfree account may sell other things).
    if (!order) return Response.json({ ok: true, ignored: true });
    if (order.status === 'paid') return Response.json({ ok: true, applied: false });
    const paid = await cashfreePaid(order);
    if (!paid) {
      console.error('cashfree webhook: Cashfree does not show this order as paid in full', order.provider_order_id);
      return Response.json({ error: 'Not paid yet.' }, { status: 409 });
    }
    const r = await applyPayment(order.provider_order_id, paid, 'webhook');
    return Response.json({ ok: true, applied: Boolean(r.applied) });
  } catch (e) {
    console.error('cashfree webhook', e.message);
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
