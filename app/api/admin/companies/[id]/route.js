import { route, json, fail, readBody } from '@/lib/api';
import { company } from '@/lib/admin-stats';
import { adminActions, changeCompany, companyRow, deleteCompany } from '@/lib/admin';
import { isId } from '@/lib/sales';

export const GET = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Company not found.', 404);
  const [found, row, done] = await Promise.all([company(params.id), companyRow(params.id), adminActions({ companyId: params.id, limit: 30 })]);
  return found ? json({ company: { ...found, ours: row.ours || found.id === user.companyId, done } }) : fail('Company not found.', 404);
}, { auth: 'platform' });

// POST { action, … }: extend { days }, plan { plan, seats, until }, end, payment { plan, seats, period, amount, how, reference, day, key },
// automation { on }, autopay_off, note { note }, block { reason } or unblock.
export const POST = route(async ({ request, user, params }) => {
  const { action, ...body } = (await readBody(request)) ?? {};
  const r = await changeCompany(user, params.id, action, body);
  return r.error ? fail(r.error, r.status) : json(r);
}, { auth: 'platform' });

// DELETE { name }: for good. The company must be blocked first, and its name typed.
export const DELETE = route(async ({ request, user, params }) => {
  const r = await deleteCompany(user, params.id, (await readBody(request))?.name);
  return r.error ? fail(r.error, r.status) : json(r);
}, { auth: 'platform' });
