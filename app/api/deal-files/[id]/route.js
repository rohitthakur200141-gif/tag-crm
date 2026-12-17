import { query } from '@/lib/db';
import { route, fail, json, readBody } from '@/lib/api';
import { dealFor } from '@/lib/after-sale';
import { serveFile } from '@/lib/serve-file';
import { isId } from '@/lib/sales';
import { audit } from '@/lib/audit';

async function find(user, id, edit = false) {
  if (!isId(id)) return null;
  const { rows: [f] } = await query('SELECT id, deal_id AS "dealId", name FROM deal_files WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  if (!f) return null;
  const { deal } = await dealFor(user, f.dealId, { edit });
  return deal ? f : null;
}

// GET: open the document (?download=1 to save it).
export const GET = route(async ({ request, user, params }) => {
  const f = await find(user, params.id);
  if (!f) return fail('Not found.', 404);
  const { rows: [file] } = await query('SELECT name, mime, size, data FROM deal_files WHERE id = $1', [f.id]);
  return serveFile(file, { download: new URL(request.url).searchParams.get('download') === '1' });
}, { anyPlan: true });

// PATCH { inPortal }: show or hide this document on the customer's portal page.
export const PATCH = route(async ({ request, user, params }) => {
  const f = await find(user, params.id, true);
  if (!f) return fail('Not found.', 404);
  const body = await readBody(request) ?? {};
  if (typeof body.inPortal !== 'boolean') return fail('Choose show or hide.');
  await query('UPDATE deal_files SET in_portal = $2 WHERE id = $1 AND company_id = $3', [f.id, body.inPortal, user.companyId]);
  audit(user, 'portal.file', `${body.inPortal ? 'Showed' : 'Hid'} ${f.name}`, f.id);
  return json({ ok: true, inPortal: body.inPortal });
}, { requires: 'active' });

export const DELETE = route(async ({ user, params }) => {
  const f = await find(user, params.id, true);
  if (!f) return fail('Not found.', 404);
  await query('DELETE FROM deal_files WHERE id = $1 AND company_id = $2', [f.id, user.companyId]);
  audit(user, 'deal.delete', `Document ${f.name}`, f.id);
  return json({ ok: true });
}, { requires: 'active' });
