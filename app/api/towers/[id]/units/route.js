import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { isId } from '@/lib/sales';
import { readUnit } from '@/lib/realty';

// POST { number, floor, kind?, carpet?, price?, facing? }: one more unit in a tower.
export const POST = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  if (!isId(params.id)) return fail('Tower not found.', 404);
  const { rows: [t] } = await query('SELECT id, project_id AS "projectId" FROM towers WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!t) return fail('Tower not found.', 404);
  const body = await readBody(request) ?? {};
  const number = text(String(body.number ?? ''), 20);
  if (!number) return fail('Enter the unit number.');
  const floor = Number(body.floor);
  if (!Number.isInteger(floor) || floor < -5 || floor > 200) return fail('Enter the floor (0 for ground).');
  const u = readUnit({ kind: body.kind, carpet: body.carpet, price: body.price, facing: body.facing });
  if (u.error) return fail(u.error);
  try {
    const { rows: [x] } = await query(`INSERT INTO units (company_id, project_id, tower_id, floor, number, kind, carpet, price, facing) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [user.companyId, t.projectId, t.id, floor, number, u.values.kind ?? '', u.values.carpet ?? null, u.values.price ?? null, u.values.facing ?? '']);
    return json({ id: x.id }, 201);
  } catch { return fail(`There’s already a unit ${number} in this tower.`); }
}, { requires: 'active' });
