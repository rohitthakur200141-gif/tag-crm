import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { canEdit, findProperty } from '@/lib/properties';

export const DELETE = route(async ({ user, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(String(params.fileId))) return fail('File not found.', 404);
  const property = await findProperty(user, params.id);
  if (!property) return fail('Property not found.', 404);
  if (!canEdit(user, property)) return fail('Only the person who added this property, or an admin, can remove files.', 403);
  const { rowCount } = await query('DELETE FROM property_files WHERE id = $1 AND property_id = $2', [params.fileId, property.id]);
  if (!rowCount) return fail('File not found.', 404);
  if (property.coverFileId === params.fileId) await query('UPDATE properties SET cover_file_id = NULL WHERE id = $1', [property.id]);
  return json({ ok: true });
});
