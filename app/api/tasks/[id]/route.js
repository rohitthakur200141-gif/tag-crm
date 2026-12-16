import { query } from '@/lib/db';
import { leadsOthers } from '@/lib/auth';
import { assignable, maskLeads } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';
import { findTask, readTask } from '@/lib/tasks';
import { fireWebhooks } from '@/lib/webhooks';

// PATCH { done?, title?, kind?, dueAt?, userId? (admins) }
export const PATCH = route(async ({ request, user, params }) => {
  const task = await findTask(user, params.id);
  if (!task) return fail('Task not found.', 404);
  const body = await readBody(request) ?? {};
  const { values: v, error } = readTask(body);
  if (error) return fail(error);
  let userId = task.userId;
  if (body.userId !== undefined && body.userId !== task.userId) {
    if (!leadsOthers(user)) return fail('Only admins and managers can give tasks to others.', 403);
    if (!(await assignable(user, body.userId))) return fail('You can give tasks only to active people in your team.');
    userId = body.userId;
  }
  const done = body.done === undefined ? null : Boolean(body.done);
  await query(
    `UPDATE tasks SET title = COALESCE($3, title), kind = COALESCE($4, kind), due_at = COALESCE($5, due_at), user_id = $6,
                      done_at = CASE WHEN $7::boolean IS NULL THEN done_at WHEN $7 THEN COALESCE(done_at, now()) ELSE NULL END
      WHERE id = $1 AND company_id = $2`,
    [task.id, user.companyId, v.title ?? null, v.kind ?? null, v.dueAt ?? null, userId, done]);
  const saved = await findTask(user, task.id);
  if (done && !task.doneAt) fireWebhooks(user.companyId, 'task.completed', { id: saved.id, title: saved.title, lead: saved.leadName, by: user.name });
  return json({ task: maskLeads(user, [saved], 'leadPhone')[0] });
}, { requires: 'active' });

// Whoever the task is for or who made it, or an admin, can delete it.
export const DELETE = route(async ({ user, params }) => {
  const task = await findTask(user, params.id);
  if (!task) return fail('Task not found.', 404);
  await query('DELETE FROM tasks WHERE id = $1 AND company_id = $2', [task.id, user.companyId]);
  return json({ ok: true });
}, { requires: 'active' });
