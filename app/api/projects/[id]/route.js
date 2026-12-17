import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { findProject, projectInventory, readProject } from '@/lib/realty';
import { audit } from '@/lib/audit';

// GET: the project with its towers and every unit.
export const GET = route(async ({ user, params }) => {
  const inv = await projectInventory(user, params.id);
  return inv ? json(inv) : fail('Project not found.', 404);
}, { anyPlan: true });

export const PATCH = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change projects.', 403);
  const p = await findProject(user, params.id);
  if (!p) return fail('Project not found.', 404);
  const r = readProject(await readBody(request) ?? {});
  if (r.error) return fail(r.error);
  const v = r.values;
  try {
    await query(`UPDATE projects SET name = COALESCE($3, name), location = COALESCE($4, location), rera = COALESCE($5, rera), notes = COALESCE($6, notes),
      lat = CASE WHEN $7 THEN $8::float8 ELSE lat END, lng = CASE WHEN $7 THEN $9::float8 ELSE lng END, updated_at = now()
      WHERE id = $1 AND company_id = $2`, [p.id, user.companyId, v.name ?? null, v.location ?? null, v.rera ?? null, v.notes ?? null, 'lat' in v, v.lat ?? null, v.lng ?? null]);
  } catch { return fail(`There’s already a project called “${v.name}”.`); }
  return json({ ok: true });
}, { requires: 'active' });

// A project with bookings can't be deleted (the bookings and their payments would lose their unit).
export const DELETE = route(async ({ user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can delete projects.', 403);
  const p = await findProject(user, params.id);
  if (!p) return fail('Project not found.', 404);
  const { rows: [b] } = await query(`SELECT count(*)::int AS n FROM bookings WHERE project_id = $1 AND status = 'active'`, [p.id]);
  if (b.n) return fail(`${p.name} has ${b.n} booking${b.n === 1 ? '' : 's'}. Cancel them first, or keep the project.`);
  await query('DELETE FROM projects WHERE id = $1 AND company_id = $2', [p.id, user.companyId]);
  audit(user, 'inventory.change', `Deleted project ${p.name}`, p.id);
  return json({ ok: true });
}, { requires: 'active' });
