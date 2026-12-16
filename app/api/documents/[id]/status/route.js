import { query, transaction } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { billingOf, findDoc, newDocToken, nextNumber, todayIn } from '@/lib/after-sale';
import { mayEdit } from '@/lib/sales';
import { audit } from '@/lib/audit';
import { fireWebhooks } from '@/lib/webhooks';

// POST { action }:
//   quote: 'sent' | 'accepted' | 'rejected' | 'draft' (reopen)
//   invoice: 'issue' (gets its number, today's date) | 'cancel' (owners and admins; the number stays used)
export const POST = route(async ({ request, user, params }) => {
  const doc = await findDoc(user, params.id);
  if (!doc) return fail('Not found.', 404);
  if (!mayEdit(user, doc.deal)) return fail('You don’t have permission to change this deal.', 403);
  const { action } = await readBody(request) ?? {};
  if (doc.kind === 'quote') {
    if (!['sent', 'accepted', 'rejected', 'draft'].includes(action)) return fail('Unknown action.');
    await query(`UPDATE documents SET status = $3, token = COALESCE(token, $4), sent_at = CASE WHEN $3 = 'sent' THEN COALESCE(sent_at, now()) ELSE sent_at END,
                   decided_at = CASE WHEN $3 IN ('accepted', 'rejected') THEN now() WHEN $3 = 'draft' THEN NULL ELSE decided_at END, updated_at = now()
                  WHERE id = $1 AND company_id = $2`, [doc.id, user.companyId, action, newDocToken()]);
    return json({ document: await findDoc(user, doc.id) });
  }
  if (action === 'issue') {
    if (doc.status !== 'draft') return fail('This invoice is already issued.', 409);
    const billing = await billingOf(user.companyId);
    const day = todayIn(billing.zone);
    await transaction(async q => {
      const number = await nextNumber(q, user.companyId, 'invoice', billing.invoicePrefix, day);
      await q(`UPDATE documents SET status = 'issued', number = $3, issue_date = $4, token = COALESCE(token, $5), updated_at = now() WHERE id = $1 AND company_id = $2 AND status = 'draft'`,
        [doc.id, user.companyId, number, day, newDocToken()]);
    });
    const saved = await findDoc(user, doc.id);
    fireWebhooks(user.companyId, 'invoice.issued', { id: saved.id, number: saved.number, total: saved.totals.total, customer: saved.customer.name, deal: doc.deal.title });
    return json({ document: saved });
  }
  if (action === 'cancel') {
    if (!isAdmin(user)) return fail('Only owners and admins can cancel an invoice.', 403);
    if (doc.status !== 'issued') return fail('Only issued invoices can be cancelled.', 409);
    await query(`UPDATE documents SET status = 'cancelled', updated_at = now() WHERE id = $1 AND company_id = $2`, [doc.id, user.companyId]);
    audit(user, 'deal.delete', `Cancelled invoice ${doc.number} (${doc.deal.title})`, doc.id);
    return json({ document: await findDoc(user, doc.id) });
  }
  return fail('Unknown action.');
}, { requires: 'active' });
