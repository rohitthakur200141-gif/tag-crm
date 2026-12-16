import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { LIMITS, canEdit, findProperty, sniff } from '@/lib/properties';

// POST multipart { file, kind: 'brochure' | 'image' }: one file per request.
export const POST = route(async ({ request, user, params }) => {
  const property = await findProperty(user, params.id);
  if (!property) return fail('Property not found.', 404);
  if (!canEdit(user, property)) return fail('Only the person who added this property, or an admin, can add files.', 403);
  if (property.brochures.length + property.images.length >= LIMITS.filesPerProperty) return fail(`A property can have up to ${LIMITS.filesPerProperty} files.`);

  let form;
  try { form = await request.formData(); } catch { return fail('The upload did not arrive. Please try again.'); }
  const file = form.get('file');
  const kind = form.get('kind') === 'image' ? 'image' : 'brochure';
  if (!file || typeof file === 'string') return fail('Choose a file.');
  if (file.size > LIMITS[kind].max) return fail(`${file.name} is too big. The limit is ${LIMITS[kind].label}.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (kind === 'brochure' && mime !== 'application/pdf') return fail(`${file.name} is not a PDF. Brochures must be PDF files.`);
  if (kind === 'image' && !mime?.startsWith('image/')) return fail(`${file.name} is not a JPG, PNG or WebP photo.`);

  const name = String(file.name || (kind === 'image' ? 'photo.jpg' : 'brochure.pdf')).replace(/[\\/\0]/g, '_').slice(0, 160);
  const { rows: [row] } = await query(
    `INSERT INTO property_files (company_id, property_id, kind, name, mime, size, data) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, kind, name, mime, size, created_at AS "createdAt"`,
    [user.companyId, property.id, kind, name, mime, bytes.length, bytes]);
  await query('UPDATE properties SET updated_at = now() WHERE id = $1', [property.id]);
  return json({ file: row }, 201);
}, { requires: 'active', upload: true });
