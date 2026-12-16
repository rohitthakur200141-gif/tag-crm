import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { cleanProperty, findProperty, listProperties } from '@/lib/properties';

// GET /api/properties: the company's property library (everyone in the company sees it).
export const GET = route(async ({ user }) => json({ properties: await listProperties(user) }));

// POST /api/properties { name, kind, price, location, mapUrl, features, description, keepUntil }
export const POST = route(async ({ request, user }) => {
  const { values, error } = cleanProperty(await readBody(request));
  if (error) return fail(error);
  const { rows: [{ count }] } = await query('SELECT count(*)::int AS count FROM properties WHERE company_id = $1', [user.companyId]);
  if (count >= 500) return fail('You have 500 properties. Delete old ones to add more.');
  const cols = Object.keys(values);
  const { rows: [row] } = await query(
    `INSERT INTO properties (company_id, created_by, ${cols.join(', ')}) VALUES ($1, $2, ${cols.map((_, i) => '$' + (i + 3)).join(', ')}) RETURNING id`,
    [user.companyId, user.id, ...Object.values(values)]);
  return json({ property: await findProperty(user, row.id) }, 201);
}, { requires: 'active' });
