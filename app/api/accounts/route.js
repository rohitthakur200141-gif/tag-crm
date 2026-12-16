import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { findAccount, readAccount } from '@/lib/sales';

// GET: every account (the companies you sell to), with how many of your contacts work there and the deal value.
export const GET = route(async ({ user }) => {
  const { rows } = await query(
    `SELECT a.id, a.name, a.city, a.website, a.phone, a.created_at AS "createdAt",
            (SELECT count(*)::int FROM leads l WHERE l.account_id = a.id AND ($2 OR l.assigned_to = ANY($3::uuid[]))) AS contacts,
            (SELECT COALESCE(sum(value), 0)::float8 FROM deals d WHERE d.account_id = a.id AND d.status = 'open') AS "openValue",
            (SELECT count(*)::int FROM deals d WHERE d.account_id = a.id AND d.status = 'open') AS "openDeals",
            (SELECT COALESCE(sum(value), 0)::float8 FROM deals d WHERE d.account_id = a.id AND d.status = 'won') AS "wonValue"
       FROM accounts a WHERE a.company_id = $1 ORDER BY lower(a.name) LIMIT 5000`,
    [user.companyId, seesAll(user), visibleIds(user)]);
  return json({ accounts: rows });
}, { anyPlan: true });

// POST { name, website?, phone?, city?, notes? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const { values: v, error } = readAccount({ name: '', ...body });
  if (error) return fail(error);
  const { rows: [dupe] } = await query('SELECT id FROM accounts WHERE company_id = $1 AND lower(name) = lower($2)', [user.companyId, v.name]);
  if (dupe) return fail(`There is already an account called “${v.name}”.`, 409);
  const { rows: [{ id }] } = await query(
    `INSERT INTO accounts (company_id, name, website, phone, city, notes, owner_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [user.companyId, v.name, v.website ?? null, v.phone ?? null, v.city ?? null, v.notes ?? '', user.id]);
  return json({ account: await findAccount(user, id) });
}, { requires: 'active' });
