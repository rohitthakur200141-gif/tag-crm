import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { listProjects, readProject } from '@/lib/realty';
import { audit } from '@/lib/audit';

// GET: every project with unit counts by status. Everyone in the company sees the inventory.
export const GET = route(async ({ user }) => json({ projects: await listProjects(user) }), { anyPlan: true });

// POST { name, location?, rera?, notes? } (admins)
export const POST = route(async ({ request, user }) => {
  if (!isAdmin(user)) return fail('Only admins can add projects.', 403);
  const r = readProject(await readBody(request) ?? {}, { creating: true });
  if (r.error) return fail(r.error);
  const v = r.values;
  const { rows: [p] } = await query(
    `INSERT INTO projects (company_id, name, location, rera, notes, lat, lng) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (company_id, lower(name)) DO NOTHING RETURNING id`, [user.companyId, v.name, v.location ?? '', v.rera ?? '', v.notes ?? '', v.lat ?? null, v.lng ?? null]);
  if (!p) return fail(`There’s already a project called “${v.name}”.`);
  audit(user, 'inventory.change', `Added project ${v.name}`, p.id);
  return json({ id: p.id }, 201);
}, { requires: 'active' });
