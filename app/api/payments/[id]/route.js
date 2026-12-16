import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { dealFor, scheduleFor } from '@/lib/after-sale';
import { isId } from '@/lib/sales';
import { audit } from '@/lib/audit';

// DELETE: remove a payment entered by mistake. Owners and admins only; it goes in the activity log.
export const DELETE = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Not found.', 404);
  const { rows: [p] } = await query('SELECT id, deal_id AS "dealId", amount::float8 AS amount, receipt_number AS "receiptNumber" FROM payments_in WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!p) return fail('Not found.', 404);
  const { deal } = await dealFor(user, p.dealId);
  if (!deal) return fail('Not found.', 404);
  await query('DELETE FROM payments_in WHERE id = $1 AND company_id = $2', [p.id, user.companyId]);
  audit(user, 'deal.delete', `Payment ${p.receiptNumber} of ₹${p.amount.toLocaleString('en-IN')} on ${deal.title}`, p.id);
  return json(await scheduleFor(user, deal.id));
}, { auth: 'admin', requires: 'active' });
