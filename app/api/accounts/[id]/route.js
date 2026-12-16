import { query } from '@/lib/db';
import { isAdmin, seesAll, visibleIds } from '@/lib/auth';
import { maskLeads } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';
import { DEAL_COLUMNS, DEAL_FROM, DEAL_VISIBLE, findAccount, readAccount, visibleArgs } from '@/lib/sales';

// GET: the account, the contacts you can see there, and its deals.
export const GET = route(async ({ user, params }) => {
  const account = await findAccount(user, params.id);
  if (!account) return fail('Account not found.', 404);
  const { rows: contacts } = await query(
    `SELECT l.id, l.name, l.phone, l.email, l.status, l.job_title AS "jobTitle", u.name AS "assignedName"
       FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.account_id = $1 AND l.company_id = $2 AND ($3 OR l.assigned_to = ANY($4::uuid[])) ORDER BY l.name`,
    [account.id, user.companyId, seesAll(user), visibleIds(user)]);
  const { rows: deals } = await query(
    `SELECT ${DEAL_COLUMNS} FROM ${DEAL_FROM} WHERE ${DEAL_VISIBLE} AND d.account_id = $4
      ORDER BY d.status = 'open' DESC, d.created_at DESC`, [...visibleArgs(user), account.id]);
  return json({ account, contacts: maskLeads(user, contacts), deals: maskLeads(user, deals, 'leadPhone') });
}, { anyPlan: true });

export const PATCH = route(async ({ request, user, params }) => {
  const account = await findAccount(user, params.id);
  if (!account) return fail('Account not found.', 404);
  const { values: v, error } = readAccount(await readBody(request) ?? {});
  if (error) return fail(error);
  if (v.name && v.name.toLowerCase() !== account.name.toLowerCase()) {
    const { rows: [dupe] } = await query('SELECT id FROM accounts WHERE company_id = $1 AND lower(name) = lower($2)', [user.companyId, v.name]);
    if (dupe) return fail(`There is already an account called “${v.name}”.`, 409);
  }
  const has = k => v[k] !== undefined;
  await query(
    `UPDATE accounts SET name = COALESCE($3, name),
                         website = CASE WHEN $4 THEN $5 ELSE website END, phone = CASE WHEN $6 THEN $7 ELSE phone END,
                         city = CASE WHEN $8 THEN $9 ELSE city END, notes = COALESCE($10, notes), updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [account.id, user.companyId, v.name ?? null, has('website'), v.website ?? null, has('phone'), v.phone ?? null, has('city'), v.city ?? null, v.notes ?? null]);
  return json({ account: await findAccount(user, account.id) });
}, { requires: 'active' });

// Admins only. Its contacts and deals stay; they just lose the link.
export const DELETE = route(async ({ user, params }) => {
  const account = await findAccount(user, params.id);
  if (!account) return fail('Account not found.', 404);
  await query('DELETE FROM accounts WHERE id = $1 AND company_id = $2', [account.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin' });
