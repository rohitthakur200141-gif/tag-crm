import 'server-only';
import { query } from './db';
import { isAdmin, seesAll, visibleIds } from './auth';
import { assignable, findLead } from './leads';
import { dealSetupOf, parseMoney } from './deals';
import { text } from './api';

const UUID = /^[0-9a-f-]{36}$/i;
export const isId = id => UUID.test(String(id ?? ''));

export const DEAL_COLUMNS = `d.id, d.title, d.value::float8 AS value, d.cost::float8 AS cost, d.stage, d.status, d.lost_reason AS "lostReason", d.lost_note AS "lostNote",
  to_char(d.expected_close, 'YYYY-MM-DD') AS "expectedClose", d.closed_at AS "closedAt", d.created_at AS "createdAt", d.updated_at AS "updatedAt",
  d.lead_id AS "leadId", l.name AS "leadName", l.phone AS "leadPhone", d.account_id AS "accountId", a.name AS "accountName",
  d.owner_id AS "ownerId", o.name AS "ownerName", to_char(d.renewal_date, 'YYYY-MM-DD') AS "renewalDate",
  (SELECT b.id FROM bookings b WHERE b.deal_id = d.id AND b.status = 'active' ORDER BY b.created_at DESC LIMIT 1) AS "bookingId"`;
export const DEAL_FROM = `deals d LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN accounts a ON a.id = d.account_id LEFT JOIN users o ON o.id = d.owner_id`;
// Owners and admins see every deal; others see deals owned by, or on leads of, the people they look after (themselves, or their teams).
export const DEAL_VISIBLE = `d.company_id = $1 AND ($2 OR d.owner_id = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))`;
export const visibleArgs = user => [user.companyId, seesAll(user), visibleIds(user)];

export async function findDeal(user, id) {
  if (!isId(id)) return null;
  const { rows: [deal] } = await query(`SELECT ${DEAL_COLUMNS} FROM ${DEAL_FROM} WHERE ${DEAL_VISIBLE} AND d.id = $4`, [...visibleArgs(user), id]);
  return deal ?? null;
}

export async function findAccount(user, id) {
  if (!isId(id)) return null;
  const { rows: [a] } = await query(
    `SELECT id, name, website, phone, city, notes, owner_id AS "ownerId", created_at AS "createdAt" FROM accounts WHERE id = $1 AND company_id = $2`,
    [id, user.companyId]);
  return a ?? null;
}

export const cleanAccountName = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

// The account with this name (any case), made if it doesn't exist yet.
export async function accountByName(user, rawName, q = query) {
  const name = cleanAccountName(rawName);
  if (!name) return null;
  const { rows: [found] } = await q('SELECT id FROM accounts WHERE company_id = $1 AND lower(name) = lower($2)', [user.companyId, name]);
  if (found) return found.id;
  const { rows: [made] } = await q(
    `INSERT INTO accounts (company_id, name, owner_id) VALUES ($1, $2, $3)
     ON CONFLICT (company_id, lower(name)) DO UPDATE SET name = accounts.name RETURNING id`, [user.companyId, name, user.id]);
  return made.id;
}

// Checks the editable parts of a deal. Returns { values } (only keys that were sent) or { error }.
export async function readDeal(user, body, { creating = false, current = null } = {}) {
  const { stages } = dealSetupOf(user);
  const v = {};
  if (creating || body.title !== undefined) {
    v.title = text(body.title, 140);
    if (!v.title) return { error: 'Give the deal a name.' };
  }
  if (creating || body.value !== undefined) {
    v.value = parseMoney(body.value ?? 0);
    if (v.value === null) return { error: 'Enter the value in rupees, like 250000 or 2.5 lakh.' };
  }
  if (body.cost !== undefined) {
    v.cost = parseMoney(body.cost ?? 0);
    if (v.cost === null) return { error: 'Enter the cost in rupees, like 50000 or 0.5 lakh.' };
  }
  if (creating || body.stage !== undefined) {
    v.stage = body.stage ?? stages[0].name;
    if (!stages.some(s => s.name === v.stage)) return { error: 'Choose a deal stage.' };
  }
  if (body.expectedClose !== undefined) {
    if (body.expectedClose === null || body.expectedClose === '') v.expectedClose = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(body.expectedClose) && !Number.isNaN(new Date(body.expectedClose).getTime())) v.expectedClose = body.expectedClose;
    else return { error: 'Choose a valid close date.' };
  }
  if (body.renewalDate !== undefined) {
    if (body.renewalDate === null || body.renewalDate === '') v.renewalDate = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(body.renewalDate) && !Number.isNaN(new Date(body.renewalDate).getTime())) v.renewalDate = body.renewalDate;
    else return { error: 'Choose a valid renewal date.' };
  }
  if (body.leadId !== undefined) {
    if (body.leadId === null) v.leadId = null;
    else {
      const lead = await findLead(user, body.leadId);
      if (!lead) return { error: 'That lead was not found.' };
      v.leadId = lead.id;
      v.lead = lead;
    }
  }
  if (body.accountName !== undefined && body.accountId === undefined) {
    v.accountId = cleanAccountName(body.accountName) ? await accountByName(user, body.accountName) : null;
  } else if (body.accountId !== undefined) {
    if (body.accountId === null) v.accountId = null;
    else if (!(await findAccount(user, body.accountId))) return { error: 'That account was not found.' };
    else v.accountId = body.accountId;
  }
  if (body.ownerId !== undefined) {
    const same = current && body.ownerId === current.ownerId;
    if (!same && !isAdmin(user) && user.role !== 'manager') return { error: 'Only admins and managers can give a deal to someone else.' };
    if (!same && body.ownerId === null && !isAdmin(user)) return { error: 'Only admins can leave a deal without an owner.' };
    if (!same && body.ownerId !== null && !(await assignable(user, body.ownerId))) return { error: 'You can give deals only to active people in your team.' };
    v.ownerId = body.ownerId;
  }
  return { values: v };
}

// Checks account details that were sent. Returns { values } or { error }.
export function readAccount(body) {
  const out = {};
  if (body.name !== undefined) { out.name = cleanAccountName(body.name); if (!out.name) return { error: 'Give the account a name.' }; }
  if (body.website !== undefined) out.website = text(body.website, 200) || null;
  if (body.phone !== undefined) out.phone = text(body.phone, 30) || null;
  if (body.city !== undefined) out.city = text(body.city, 80) || null;
  if (body.notes !== undefined) out.notes = text(body.notes, 4000);
  return { values: out };
}

// Editing a deal someone else owns needs the "edit other people's deals" switch (owners and admins always have it).
export const mayEdit = (user, deal) => deal.ownerId === user.id || isAdmin(user) || user.perms.editOthersDeals;
