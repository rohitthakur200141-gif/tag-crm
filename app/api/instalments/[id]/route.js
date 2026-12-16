import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { dealFor, scheduleFor, validDay } from '@/lib/after-sale';
import { isId } from '@/lib/sales';

async function find(user, id) {
  if (!isId(id)) return {};
  const { rows: [i] } = await query('SELECT id, deal_id AS "dealId" FROM instalments WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  if (!i) return {};
  const r = await dealFor(user, i.dealId, { edit: true });
  return { inst: r.deal ? i : null, ...r };
}

// PATCH { name?, dueDate?, amount? }: moving the date resets its reminders.
export const PATCH = route(async ({ request, user, params }) => {
  const { inst, error, status } = await find(user, params.id);
  if (!inst) return fail(error ?? 'Not found.', status ?? 404);
  const b = await readBody(request) ?? {};
  if (b.dueDate !== undefined && !validDay(b.dueDate)) return fail('Choose the due date.');
  if (b.amount !== undefined && !(Number(b.amount) > 0)) return fail('Enter the amount.');
  await query(`UPDATE instalments SET name = COALESCE(NULLIF($3, ''), name), due_date = COALESCE($4::date, due_date), amount = COALESCE($5, amount),
                 alerts = CASE WHEN $4::date IS NOT NULL AND $4::date <> due_date THEN '{}' ELSE alerts END WHERE id = $1 AND company_id = $2`,
    [inst.id, user.companyId, text(b.name ?? '', 80), b.dueDate ?? null, b.amount !== undefined ? Number(b.amount) : null]);
  return json(await scheduleFor(user, inst.dealId));
}, { requires: 'active' });

// DELETE: payments made against it stay, just not linked to it.
export const DELETE = route(async ({ user, params }) => {
  const { inst, error, status } = await find(user, params.id);
  if (!inst) return fail(error ?? 'Not found.', status ?? 404);
  await query('DELETE FROM instalments WHERE id = $1 AND company_id = $2', [inst.id, user.companyId]);
  return json(await scheduleFor(user, inst.dealId));
}, { requires: 'active' });
