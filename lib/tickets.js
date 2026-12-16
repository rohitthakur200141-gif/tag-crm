import 'server-only';
import { query } from './db';
import { seesAll, visibleIds } from './auth';
import { text } from './api';
import { TICKET_PRIORITY, TICKET_STATUS } from './invoicing';
import { isId } from './sales';

// Support tickets after the sale. You see a ticket if it's yours (assigned or raised), or its deal or lead is one you can see.
export const TICKET_COLUMNS = `t.id, t.number, t.subject, t.description, t.status, t.priority, t.created_at AS "createdAt", t.updated_at AS "updatedAt", t.closed_at AS "closedAt",
  t.deal_id AS "dealId", d.title AS "dealTitle", COALESCE(t.lead_id, d.lead_id) AS "leadId", COALESCE(l.name, dl.name) AS "leadName",
  t.assigned_to AS "assignedTo", a.name AS "assignedName", t.created_by AS "createdBy", c.name AS "createdByName"`;
export const TICKET_FROM = `tickets t LEFT JOIN deals d ON d.id = t.deal_id LEFT JOIN leads dl ON dl.id = d.lead_id LEFT JOIN leads l ON l.id = t.lead_id
  LEFT JOIN users a ON a.id = t.assigned_to LEFT JOIN users c ON c.id = t.created_by`;
export const TICKET_VISIBLE = `t.company_id = $1 AND ($2 OR t.assigned_to = ANY($3::uuid[]) OR t.created_by = $4 OR d.owner_id = ANY($3::uuid[])
  OR dl.assigned_to = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))`;
export const ticketArgs = user => [user.companyId, seesAll(user), visibleIds(user), user.id];

export async function findTicket(user, id) {
  if (!isId(id)) return null;
  const { rows: [t] } = await query(`SELECT ${TICKET_COLUMNS} FROM ${TICKET_FROM} WHERE ${TICKET_VISIBLE} AND t.id = $5`, [...ticketArgs(user), id]);
  return t ?? null;
}

export function readTicket(body, { creating = false } = {}) {
  const v = {};
  if (creating || body.subject !== undefined) { v.subject = text(body.subject, 200); if (!v.subject) return { error: 'Say what the problem is.' }; }
  if (body.description !== undefined) v.description = text(body.description, 4000);
  if (body.status !== undefined) { if (!TICKET_STATUS.some(([s]) => s === body.status)) return { error: 'Choose a status.' }; v.status = body.status; }
  if (body.priority !== undefined) { if (!TICKET_PRIORITY.some(([p]) => p === body.priority)) return { error: 'Choose a priority.' }; v.priority = body.priority; }
  return { values: v };
}
