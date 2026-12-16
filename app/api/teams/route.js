import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { audit } from '@/lib/audit';
import { checkManager } from '@/lib/team';

// GET: teams (branches) with their manager and members. POST { name, managerId? }. Owners and admins.
export const GET = route(async ({ user }) => {
  const { rows } = await query(
    `SELECT t.id, t.name, t.manager_id AS "managerId", m.name AS "managerName",
            (SELECT count(*)::int FROM users u WHERE u.team_id = t.id AND u.active) AS members
       FROM teams t LEFT JOIN users m ON m.id = t.manager_id WHERE t.company_id = $1 ORDER BY lower(t.name)`, [user.companyId]);
  return json({ teams: rows });
}, { auth: 'admin', anyPlan: true });

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const name = text(body.name, 60);
  if (!name) return fail('Name the team, e.g. Pune branch.');
  const mgr = await checkManager(user, body.managerId);
  if (mgr.error) return fail(mgr.error);
  const { rows: [t] } = await query(
    `INSERT INTO teams (company_id, name, manager_id) VALUES ($1, $2, $3) ON CONFLICT (company_id, lower(name)) DO NOTHING RETURNING id`,
    [user.companyId, name, mgr.id]);
  if (!t) return fail(`There is already a team called “${name}”.`, 409);
  // The manager belongs to the team they lead, unless they're already in one.
  if (mgr.id) await query('UPDATE users SET team_id = $2 WHERE id = $1 AND team_id IS NULL', [mgr.id, t.id]);
  audit(user, 'teams.change', `Made team ${name}`, t.id);
  return json({ id: t.id }, 201);
}, { auth: 'admin', requires: 'team' });
