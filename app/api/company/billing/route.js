import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { billingOf, cleanBilling } from '@/lib/after-sale';
import { audit } from '@/lib/audit';

// GET: the company's billing details (everyone: quotes and invoices show them). PUT: owners and admins change them.
export const GET = route(async ({ user }) => json({ billing: await billingOf(user.companyId) }), { anyPlan: true });

export const PUT = route(async ({ request, user }) => {
  const r = cleanBilling(await readBody(request) ?? {});
  if (r.error) return fail(r.error);
  await query('UPDATE companies SET billing = $2::jsonb WHERE id = $1', [user.companyId, JSON.stringify(r.billing)]);
  audit(user, 'settings.change', 'Billing details (GSTIN, bank, invoice numbering)');
  return json({ billing: await billingOf(user.companyId) });
}, { auth: 'admin', requires: 'active' });
