import { query } from '@/lib/db';
import { sniff } from '@/lib/properties';
import { route, json, fail } from '@/lib/api';
import { logoResponse } from '@/lib/serve-file';

const MAX = 1024 * 1024;

export const GET = route(async ({ user }) => {
  const { rows: [row] } = await query('SELECT logo, logo_mime FROM companies WHERE id = $1 AND logo IS NOT NULL', [user.companyId]);
  return row ? logoResponse(row) : fail('No logo.', 404);
}, { anyPlan: true });

// POST multipart { file }: a PNG, JPG or WebP up to 1 MB (the page shrinks it first).
export const POST = route(async ({ request, user }) => {
  let form;
  try { form = await request.formData(); } catch { return fail('The upload did not arrive. Please try again.'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail('Choose an image.');
  if (file.size > MAX) return fail('The logo must be under 1 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime?.startsWith('image/')) return fail('Use a PNG, JPG or WebP image.');
  await query('UPDATE companies SET logo = $2, logo_mime = $3, logo_updated_at = now() WHERE id = $1', [user.companyId, bytes, mime]);
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true, upload: true });

export const DELETE = route(async ({ user }) => {
  await query('UPDATE companies SET logo = NULL, logo_mime = NULL, logo_updated_at = now() WHERE id = $1', [user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
