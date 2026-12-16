import 'server-only';
import { query } from './db';
import { seesAll, visibleIds } from './auth';
import { text, parseDate } from './api';
import { TASK_KINDS } from './automation-kinds';
import { isId } from './sales';

export const TASK_COLUMNS = `t.id, t.kind, t.title, t.due_at AS "dueAt", t.done_at AS "doneAt", t.created_at AS "createdAt",
  t.user_id AS "userId", u.name AS "userName", t.lead_id AS "leadId", l.name AS "leadName", l.phone AS "leadPhone",
  t.deal_id AS "dealId", d.title AS "dealTitle", t.created_by AS "createdBy"`;
export const TASK_FROM = `tasks t LEFT JOIN users u ON u.id = t.user_id LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN deals d ON d.id = t.deal_id`;

// Owners and admins see every task; managers their teams' tasks; everyone sees tasks given to them or made by them.
export async function findTask(user, id) {
  if (!isId(id)) return null;
  const { rows: [t] } = await query(
    `SELECT ${TASK_COLUMNS} FROM ${TASK_FROM} WHERE t.id = $1 AND t.company_id = $2 AND ($3 OR t.user_id = ANY($4::uuid[]) OR t.created_by = $5)`,
    [id, user.companyId, seesAll(user), visibleIds(user), user.id]);
  return t ?? null;
}

export const cleanKind = k => (TASK_KINDS.some(([id]) => id === k) ? k : 'other');

// Checks a task's editable parts. Returns { values } or { error }.
export function readTask(body, { creating = false } = {}) {
  const v = {};
  if (creating || body.title !== undefined) { v.title = text(body.title, 200); if (!v.title) return { error: 'Say what needs doing.' }; }
  if (creating || body.kind !== undefined) v.kind = cleanKind(body.kind);
  if (creating || body.dueAt !== undefined) {
    const due = parseDate(body.dueAt);
    if (!due) return { error: 'Choose when it’s due.' };
    v.dueAt = due;
  }
  return { values: v };
}

export async function createTask(companyId, { userId, createdBy = null, leadId = null, dealId = null, kind = 'call', title, dueAt }) {
  const { rows: [t] } = await query(
    `INSERT INTO tasks (company_id, user_id, created_by, lead_id, deal_id, kind, title, due_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [companyId, userId, createdBy, leadId, dealId, cleanKind(kind), String(title).slice(0, 200), dueAt]);
  return t.id;
}
