import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { dealFor, readPayment, recordPayment, scheduleFor } from '@/lib/after-sale';
import { isId } from '@/lib/sales';
import { fireWebhooks } from '@/lib/webhooks';

// POST { amount, paidOn, mode, reference?, note?, instalmentId?, invoiceId? }: money received. Gets a receipt number.
export const POST = route(async ({ request, user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id, { edit: true });
  if (error) return fail(error, status);
  const body = await readBody(request) ?? {};
  const r = readPayment(body);
  if (r.error) return fail(r.error);
  let instalmentId = null, invoiceId = null;
  if (body.instalmentId) {
    if (!isId(body.instalmentId) || !(await query('SELECT 1 FROM instalments WHERE id = $1 AND deal_id = $2', [body.instalmentId, deal.id])).rows.length) return fail('That instalment was not found.');
    instalmentId = body.instalmentId;
  }
  if (body.invoiceId) {
    if (!isId(body.invoiceId) || !(await query(`SELECT 1 FROM documents WHERE id = $1 AND deal_id = $2 AND kind = 'invoice' AND status = 'issued'`, [body.invoiceId, deal.id])).rows.length) return fail('That invoice was not found or isn’t issued.');
    invoiceId = body.invoiceId;
  }
  const p = await recordPayment(user, deal, r.values, { instalmentId, invoiceId });
  fireWebhooks(user.companyId, 'payment.received', { id: p.id, receipt: p.receiptNumber, amount: r.values.amount, mode: r.values.mode, paidOn: r.values.paidOn, deal: deal.title });
  return json({ payment: p, ...(await scheduleFor(user, deal.id)) }, 201);
}, { requires: 'active' });
