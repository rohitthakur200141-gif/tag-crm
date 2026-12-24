import { query } from '@/lib/db';
import { leadsOthers, seesAll, visibleIds } from '@/lib/auth';
import { assignable, findLead, maskLeads } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';
import { TASK_COLUMNS, TASK_FROM, createTask, findTask, readTask } from '@/lib/tasks';
import { findDeal, isId } from '@/lib/sales';
import { TALK_KINDS, clashResponse, findClash } from '@/lib/busy';
import { fireWebhooks } from '@/lib/webhooks';

// GET ?scope=mine|all (all = everyone for owners and admins, the team for managers) &status=open|done &leadId= (every task on that lead you may see)
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const wide = sp.get('scope') === 'all' || Boolean(sp.get('leadId'));
  const everyone = seesAll(user) && wide;
  const ids = wide ? visibleIds(user) : [user.id];
  const done = sp.get('status') === 'done';
  const leadId = sp.get('leadId');
  if (leadId && !isId(leadId)) return fail('Not found.', 404);
  const { rows } = await query(
    `SELECT ${TASK_COLUMNS} FROM ${TASK_FROM}
      WHERE t.company_id = $1 AND ($2 OR t.user_id = ANY($3::uuid[]) OR ($4::uuid IS NOT NULL AND t.created_by = $5))
        AND ($4::uuid IS NULL OR t.lead_id = $4)
        AND (CASE WHEN $6 THEN t.done_at IS NOT NULL AND t.done_at > now() - interval '30 days' ELSE t.done_at IS NULL END)
      ORDER BY ${done ? 't.done_at DESC' : 't.due_at'} LIMIT 500`,
    [user.companyId, everyone, ids, leadId || null, user.id, done]);
  return json({ tasks: maskLeads(user, rows, 'leadPhone') });
});

// POST { title, kind, dueAt, leadId?, dealId?, userId? (admins give tasks to others) }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const { values: v, error } = readTask(body, { creating: true });
  if (error) return fail(error);
  let userId = user.id;
  if (body.userId && body.userId !== user.id) {
    if (!leadsOthers(user)) return fail('Only admins and managers can give tasks to others.', 403);
    if (!(await assignable(user, body.userId))) return fail('You can give tasks only to active people in your team.');
    userId = body.userId;
  }
  const lead = body.leadId ? await findLead(user, body.leadId) : null;
  if (body.leadId && !lead) return fail('That lead was not found.');
  const deal = body.dealId ? await findDeal(user, body.dealId) : null;
  if (body.dealId && !deal) return fail('That deal was not found.');
  const clash = TALK_KINDS.includes(v.kind) && await findClash(user, { userId, at: v.dueAt, leadId: lead?.id });
  if (clash) return clashResponse(user, clash);
  const id = await createTask(user.companyId, { userId, createdBy: user.id, leadId: lead?.id ?? null, dealId: deal?.id ?? null, ...v });
  const task = await findTask(user, id);
  fireWebhooks(user.companyId, 'task.created', { id, title: task.title, kind: task.kind, dueAt: task.dueAt, for: task.userName, lead: task.leadName, by: user.name });
  return json({ task: maskLeads(user, [task], 'leadPhone')[0] }, 201);
}, { requires: 'active' });
