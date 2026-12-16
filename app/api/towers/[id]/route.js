import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { isId } from '@/lib/sales';
import { audit } from '@/lib/audit';

async function tower(user, id) {
  if (!isId(id)) return null;
  const { rows: [t] } = await query('SELECT t.id, t.name, t.project_id AS "projectId", p.name AS "projectName" FROM towers t JOIN projects p ON p.id = t.project_id WHERE t.id = $1 AND t.company_id = $2', [id, user.companyId]);
  return t ?? null;
}

// PATCH { name }
export const PATCH = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  const t = await tower(user, params.id);
  if (!t) return fail('Tower not found.', 404);
  const name = text(String((await readBody(request))?.name ?? ''), 40).replace(/\s+/g, ' ');
  if (!name) return fail('Give it a name.');
  try { await query('UPDATE towers SET name = $2 WHERE id = $1', [t.id, name]); } catch { return fail(`There’s already a tower called “${name}”.`); }
  return json({ ok: true });
}, { requires: 'active' });

export const DELETE = route(async ({ user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  const t = await tower(user, params.id);
  if (!t) return fail('Tower not found.', 404);
  const { rows: [b] } = await query(`SELECT count(*)::int AS n FROM bookings b JOIN units u ON u.id = b.unit_id WHERE u.tower_id = $1 AND b.status = 'active'`, [t.id]);
  if (b.n) return fail(`${t.name} has ${b.n} booking${b.n === 1 ? '' : 's'}. Cancel them first.`);
  await query('DELETE FROM towers WHERE id = $1', [t.id]);
  audit(user, 'inventory.change', `Deleted ${t.name} from ${t.projectName}`, t.id);
  return json({ ok: true });
}, { requires: 'active' });
