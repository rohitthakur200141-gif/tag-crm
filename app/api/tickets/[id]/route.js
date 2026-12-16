import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findTicket, readTicket } from '@/lib/tickets';
import { assignable } from '@/lib/leads';

// GET: the ticket and its notes.
export const GET = route(async ({ user, params }) => {
  const t = await findTicket(user, params.id);
  if (!t) return fail('Ticket not found.', 404);
  const { rows: notes } = await query(`SELECT n.id, n.body, n.created_at AS "createdAt", u.name AS "byName" FROM ticket_notes n LEFT JOIN users u ON u.id = n.user_id
                                         WHERE n.ticket_id = $1 ORDER BY n.created_at`, [t.id]);
  return json({ ticket: t, notes });
}, { anyPlan: true });

// PATCH { subject?, description?, status?, priority?, assignedTo? }
export const PATCH = route(async ({ request, user, params }) => {
  const t = await findTicket(user, params.id);
  if (!t) return fail('Ticket not found.', 404);
  const body = await readBody(request) ?? {};
  const r = readTicket(body);
  if (r.error) return fail(r.error);
  const v = r.values;
  let assignedTo = t.assignedTo;
  if (body.assignedTo !== undefined && body.assignedTo !== t.assignedTo) {
    if (!(await assignable(user, body.assignedTo))) return fail('You can give tickets only to active people in your team.');
    assignedTo = body.assignedTo;
  }
  await query(`UPDATE tickets SET subject = COALESCE($3, subject), description = COALESCE($4, description), status = COALESCE($5, status), priority = COALESCE($6, priority),
                 assigned_to = $7, closed_at = CASE WHEN COALESCE($5, status) = 'closed' THEN COALESCE(closed_at, now()) ELSE NULL END, updated_at = now()
                WHERE id = $1 AND company_id = $2`,
    [t.id, user.companyId, v.subject ?? null, v.description ?? null, v.status ?? null, v.priority ?? null, assignedTo]);
  if (assignedTo !== t.assignedTo && assignedTo !== user.id) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
    [user.companyId, assignedTo, t.leadId, `Ticket #${t.number} given to you: ${t.subject}`]);
  return json({ ticket: await findTicket(user, t.id) });
}, { requires: 'active' });
