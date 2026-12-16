import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { audit } from '@/lib/audit';
import { checkManager } from '@/lib/team';
import { isId } from '@/lib/sales';

async function find(user, id) {
  if (!isId(id)) return null;
  const { rows: [t] } = await query('SELECT id, name, manager_id AS "managerId" FROM teams WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return t ?? null;
}

// PATCH { name?, managerId? }
export const PATCH = route(async ({ request, user, params }) => {
  const t = await find(user, params.id);
  if (!t) return fail('Team not found.', 404);
  const body = await readBody(request) ?? {};
  const name = body.name !== undefined ? text(body.name, 60) : t.name;
  if (!name) return fail('Name the team.');
  let managerId = t.managerId;
  if (body.managerId !== undefined) {
    const mgr = await checkManager(user, body.managerId);
    if (mgr.error) return fail(mgr.error);
    managerId = mgr.id;
  }
  const r = await query('UPDATE teams SET name = $3, manager_id = $4 WHERE id = $1 AND company_id = $2 AND NOT EXISTS (SELECT 1 FROM teams x WHERE x.company_id = $2 AND lower(x.name) = lower($3) AND x.id <> $1)',
    [t.id, user.companyId, name, managerId]);
  if (!r.rowCount) return fail(`There is already a team called “${name}”.`, 409);
  if (managerId) await query('UPDATE users SET team_id = $2 WHERE id = $1 AND team_id IS NULL', [managerId, t.id]);
  audit(user, 'teams.change', `Changed team ${name}`, t.id);
  return json({ ok: true });
}, { auth: 'admin', requires: 'team' });

// Members stay; they just aren't in a team any more.
export const DELETE = route(async ({ user, params }) => {
  const t = await find(user, params.id);
  if (!t) return fail('Team not found.', 404);
  await query('DELETE FROM teams WHERE id = $1 AND company_id = $2', [t.id, user.companyId]);
  audit(user, 'teams.change', `Deleted team ${t.name}`, t.id);
  return json({ ok: true });
}, { auth: 'admin', requires: 'team' });
