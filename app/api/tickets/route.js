import { query, transaction } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { TICKET_COLUMNS, TICKET_FROM, TICKET_VISIBLE, findTicket, readTicket, ticketArgs } from '@/lib/tickets';
import { assignable, findLead } from '@/lib/leads';
import { dealFor } from '@/lib/after-sale';
import { isId } from '@/lib/sales';
import { fireWebhooks } from '@/lib/webhooks';

// GET ?status=open|closed|all &dealId= : tickets you can see, newest change first.
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const status = sp.get('status') ?? 'open';
  const dealId = sp.get('dealId');
  if (dealId && !isId(dealId)) return fail('Not found.', 404);
  const { rows } = await query(
    `SELECT ${TICKET_COLUMNS} FROM ${TICKET_FROM}
      WHERE ${TICKET_VISIBLE} AND ($5::uuid IS NULL OR t.deal_id = $5)
        AND (CASE $6 WHEN 'open' THEN t.status <> 'closed' WHEN 'closed' THEN t.status = 'closed' ELSE true END)
      ORDER BY (t.status = 'closed'), CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, t.updated_at DESC LIMIT 500`,
    [...ticketArgs(user), dealId || null, status]);
  return json({ tickets: rows });
}, { anyPlan: true });

// POST { subject, description?, priority?, dealId? | leadId?, assignedTo? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const r = readTicket(body, { creating: true });
  if (r.error) return fail(r.error);
  let dealId = null, leadId = null;
  if (body.dealId) { const d = await dealFor(user, body.dealId); if (d.error) return fail(d.error, d.status); dealId = d.deal.id; }
  else if (body.leadId) { const l = await findLead(user, body.leadId); if (!l) return fail('That lead was not found.'); leadId = l.id; }
  let assignedTo = user.id;
  if (body.assignedTo && body.assignedTo !== user.id) {
    if (!(await assignable(user, body.assignedTo))) return fail('You can give tickets only to active people in your team.');
    assignedTo = body.assignedTo;
  }
  const id = await transaction(async q => {
    await q('SELECT id FROM companies WHERE id = $1 FOR UPDATE', [user.companyId]);
    const { rows: [{ n }] } = await q('SELECT COALESCE(max(number), 0)::int + 1 AS n FROM tickets WHERE company_id = $1', [user.companyId]);
    const { rows: [t] } = await q(
      `INSERT INTO tickets (company_id, number, deal_id, lead_id, subject, description, priority, assigned_to, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [user.companyId, n, dealId, leadId, r.values.subject, r.values.description ?? '', r.values.priority ?? 'normal', assignedTo, user.id]);
    return t.id;
  });
  const t = await findTicket(user, id);
  if (assignedTo !== user.id) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
    [user.companyId, assignedTo, t.leadId, `New ticket #${t.number}: ${t.subject} (from ${user.name})`]);
  fireWebhooks(user.companyId, 'ticket.created', { id, number: t.number, subject: t.subject, priority: t.priority, deal: t.dealTitle, lead: t.leadName, by: user.name });
  return json({ ticket: t }, 201);
}, { requires: 'active' });
