import { query, transaction } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { findProject, readUnit, towerUnits } from '@/lib/realty';
import { audit } from '@/lib/audit';

// POST { name, floors, perFloor, startFloor (0 or 1), numbering: 'floor' | 'serial', kind?, carpet?, price?, facing? }
// Adds a tower (or block / phase) and all its units in one go; each unit can be changed afterwards.
export const POST = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  const p = await findProject(user, params.id);
  if (!p) return fail('Project not found.', 404);
  const body = await readBody(request) ?? {};
  const name = text(String(body.name ?? ''), 40).replace(/\s+/g, ' ');
  if (!name) return fail('Name the tower, like A or Tower 1.');
  const floors = Number(body.floors), perFloor = Number(body.perFloor), startFloor = Number(body.startFloor ?? 1);
  if (!Number.isInteger(floors) || floors < 1 || floors > 100) return fail('Floors: a number from 1 to 100.');
  if (!Number.isInteger(perFloor) || perFloor < 1 || perFloor > 60) return fail('Units on each floor: a number from 1 to 60.');
  if (![0, 1].includes(startFloor)) return fail('Start from the ground floor or the 1st floor.');
  if (floors * perFloor > 2000) return fail('That’s more than 2,000 units. Split it into two towers.');
  const u = readUnit({ kind: body.kind, carpet: body.carpet, price: body.price, facing: body.facing });
  if (u.error) return fail(u.error);
  const units = towerUnits({ floors, perFloor, startFloor, numbering: body.numbering === 'serial' ? 'serial' : 'floor' });
  try {
    const id = await transaction(async q => {
      const { rows: [{ n }] } = await q('SELECT count(*)::int AS n FROM towers WHERE project_id = $1', [p.id]);
      const { rows: [t] } = await q('INSERT INTO towers (company_id, project_id, name, position) VALUES ($1, $2, $3, $4) RETURNING id', [user.companyId, p.id, name, n]);
      await q(`INSERT INTO units (company_id, project_id, tower_id, floor, number, kind, carpet, price, facing)
               SELECT $1, $2, $3, f, num, $6, $7, $8, $9 FROM unnest($4::int[], $5::text[]) AS x(f, num)`,
        [user.companyId, p.id, t.id, units.map(x => x.floor), units.map(x => x.number), u.values.kind ?? '', u.values.carpet ?? null, u.values.price ?? null, u.values.facing ?? '']);
      return t.id;
    });
    audit(user, 'inventory.change', `Added ${name} to ${p.name} (${units.length} units)`, id);
    return json({ id, units: units.length }, 201);
  } catch { return fail(`${p.name} already has a tower called “${name}”.`); }
}, { requires: 'active' });
