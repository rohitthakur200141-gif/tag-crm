import 'server-only';
import { query } from './db';
import { seesAll, visibleIds } from './auth';
import { maskPhone } from './permissions';

export const LEAD_COLUMNS = `l.id, l.name, l.phone, l.email, l.details, l.status, l.chance, l.next_call_at AS "nextCallAt", l.retry_at AS "retryAt", l.source, l.tags,
  l.assigned_to AS "assignedTo", u.name AS "assignedName", l.created_at AS "createdAt",
  l.account_id AS "accountId", l.job_title AS "jobTitle", (SELECT a.name FROM accounts a WHERE a.id = l.account_id) AS "accountName",
  l.consent, l.consent_source AS "consentSource", l.consent_at AS "consentAt", l.dnd, l.dnd_source AS "dndSource"`;

// Owners and admins can open any lead in their company; managers their teams' leads; others only leads assigned to them.
export async function findLead(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const { rows: [lead] } = await query(
    `SELECT ${LEAD_COLUMNS} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.id = $1 AND l.company_id = $2 AND ($3 OR l.assigned_to = ANY($4::uuid[]))`,
    [id, user.companyId, seesAll(user), visibleIds(user)],
  );
  return lead ?? null;
}

// Someone you may give leads or tasks to: owners and admins: any active teammate; managers: active people in their teams; others: nobody else.
export async function assignable(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  if (!seesAll(user) && !visibleIds(user).includes(id)) return null;
  const { rows: [m] } = await query('SELECT id FROM users WHERE id = $1 AND company_id = $2 AND active', [id, user.companyId]);
  return m ?? null;
}

// A user id in the same company, or null.
export async function teamMember(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const { rows: [member] } = await query('SELECT id FROM users WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return member ?? null;
}

// Tags: up to 12 short labels, no repeats (ignoring case).
export function cleanTags(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const raw of input) {
    const tag = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (tag && !out.some(t => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

export const cleanSource = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;

// For people who may not see full numbers: "98•••••210" in what goes to the browser, with phoneMasked set,
// so the screen asks the server for the number only when calling (and that is logged).
// Server code keeps using the real number; only responses are masked.
export function maskLeads(user, rows, key = 'phone') {
  if (user.perms?.seePhones !== false || !Array.isArray(rows)) return rows;
  return rows.map(r => (r?.[key] ? { ...r, [key]: maskPhone(r[key]), ...(key === 'phone' ? { phoneMasked: true, email: r.email ? r.email.replace(/^(.).*(@.*)$/, '$1•••$2') : r.email } : {}) } : r));
}
export const maskLead = (user, lead) => (lead ? maskLeads(user, [lead])[0] : lead);
