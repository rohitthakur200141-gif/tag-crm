import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { canEdit, cleanProperty, findProperty } from '@/lib/properties';

export const GET = route(async ({ user, params }) => {
  const property = await findProperty(user, params.id);
  return property ? json({ property }) : fail('Property not found.', 404);
});

// PATCH: change any of the fields.
export const PATCH = route(async ({ request, user, params }) => {
  const property = await findProperty(user, params.id);
  if (!property) return fail('Property not found.', 404);
  if (!canEdit(user, property)) return fail('Only the person who added this property, or an admin, can change it.', 403);
  const { values, error } = cleanProperty(await readBody(request), { partial: true });
  if (error) return fail(error);
  const cols = Object.keys(values);
  if (cols.length) {
    await query(
      `UPDATE properties SET ${cols.map((c, i) => `${c} = $${i + 3}`).join(', ')}, updated_at = now() WHERE id = $1 AND company_id = $2`,
      [property.id, user.companyId, ...Object.values(values)]);
  }
  return json({ property: await findProperty(user, property.id) });
}, { requires: 'active' });

// DELETE: removes the property, its files and its share links.
export const DELETE = route(async ({ user, params }) => {
  const property = await findProperty(user, params.id);
  if (!property) return fail('Property not found.', 404);
  if (!canEdit(user, property)) return fail('Only the person who added this property, or an admin, can delete it.', 403);
  await query('DELETE FROM properties WHERE id = $1 AND company_id = $2', [property.id, user.companyId]);
  return json({ ok: true });
});
