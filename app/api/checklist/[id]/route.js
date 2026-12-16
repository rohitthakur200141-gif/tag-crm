import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { checklistItems, dealFor } from '@/lib/after-sale';
import { isId } from '@/lib/sales';

async function find(user, id) {
  if (!isId(id)) return null;
  const { rows: [c] } = await query('SELECT id, deal_id AS "dealId" FROM deal_tasks WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  if (!c) return null;
  const { deal } = await dealFor(user, c.dealId, { edit: true });
  return deal ? c : null;
}

// PATCH { done?, text? }
export const PATCH = route(async ({ request, user, params }) => {
  const c = await find(user, params.id);
  if (!c) return fail('Not found.', 404);
  const b = await readBody(request) ?? {};
  await query(`UPDATE deal_tasks SET text = COALESCE(NULLIF($3, ''), text),
                 done_at = CASE WHEN $4::boolean IS NULL THEN done_at WHEN $4 THEN COALESCE(done_at, now()) ELSE NULL END,
                 done_by = CASE WHEN $4::boolean IS NULL THEN done_by WHEN $4 THEN $5::uuid ELSE NULL END WHERE id = $1 AND company_id = $2`,
    [c.id, user.companyId, text(b.text ?? '', 200), b.done === undefined ? null : Boolean(b.done), user.id]);
  return json({ items: await checklistItems(user.companyId, c.dealId) });
}, { requires: 'active' });

export const DELETE = route(async ({ user, params }) => {
  const c = await find(user, params.id);
  if (!c) return fail('Not found.', 404);
  await query('DELETE FROM deal_tasks WHERE id = $1 AND company_id = $2', [c.id, user.companyId]);
  return json({ items: await checklistItems(user.companyId, c.dealId) });
}, { requires: 'active' });
