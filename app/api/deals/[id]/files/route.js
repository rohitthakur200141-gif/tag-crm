import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { dealFor } from '@/lib/after-sale';
import { sniff } from '@/lib/properties';
import { FILE_KINDS } from '@/lib/invoicing';

const MAX = 10 * 1024 * 1024;

// GET: the deal's documents (KYC, agreement…), without their contents.
export const GET = route(async ({ user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id);
  if (error) return fail(error, status);
  const { rows } = await query(`SELECT f.id, f.kind, f.name, f.mime, f.size, f.in_portal AS "inPortal", f.created_at AS "createdAt", u.name AS "byName" FROM deal_files f LEFT JOIN users u ON u.id = f.uploaded_by
                                  WHERE f.deal_id = $1 AND f.company_id = $2 ORDER BY f.created_at DESC`, [deal.id, user.companyId]);
  return json({ files: rows });
}, { anyPlan: true });

// POST multipart { file, kind }: a PDF or photo, up to 10 MB.
export const POST = route(async ({ request, user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id, { edit: true });
  if (error) return fail(error, status);
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM deal_files WHERE deal_id = $1', [deal.id]);
  if (n >= 50) return fail('A deal can have up to 50 documents.');
  let form;
  try { form = await request.formData(); } catch { return fail('The upload did not arrive. Please try again.'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail('Choose a file.');
  if (file.size > MAX) return fail(`${file.name} is too big. The limit is 10 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (mime !== 'application/pdf' && !mime?.startsWith('image/')) return fail(`${file.name} isn’t a PDF or a JPG, PNG or WebP photo.`);
  const kind = FILE_KINDS.includes(form.get('kind')) ? form.get('kind') : 'Other';
  const name = String(file.name || 'document').replace(/[\\/\0]/g, '_').slice(0, 160);
  const { rows: [f] } = await query(
    `INSERT INTO deal_files (company_id, deal_id, kind, name, mime, size, data, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [user.companyId, deal.id, kind, name, mime, bytes.length, bytes, user.id]);
  return json({ id: f.id }, 201);
}, { requires: 'active', upload: true });
