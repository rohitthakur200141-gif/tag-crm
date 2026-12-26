import { query } from '@/lib/db';
import { isAdmin, leadsOthers } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { assignable, cleanSource, cleanTags, findLead, maskLead } from '@/lib/leads';
import { route, json, fail, readBody, text } from '@/lib/api';
import { setupOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { accountByName, cleanAccountName, findAccount } from '@/lib/sales';

// Checks one field value against the company's field definition (if there is one).
function checkValue(field, value) {
  if (!field || value === '') return null;
  if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(value.replace(/,/g, ''))) return `${field.label} must be a number.`;
  if (field.type === 'date' && Number.isNaN(new Date(value).getTime())) return `${field.label} must be a date.`;
  if (field.type === 'select' && !field.options.includes(value)) return `Pick one of the choices for ${field.label}.`;
  return null;
}

export const GET = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  return lead ? json({ lead: maskLead(user, lead) }) : fail('Lead not found.', 404);
});

// PATCH { name?, tags?, source?, assignTo?, details?: { field: value } (an empty value removes that field),
//         accountId? | accountName? (links or makes the account; null/'' unlinks), jobTitle? }. Anyone who can open the lead can rename and tag it;
// assigning to someone else needs an admin on the Team plan.
export const PATCH = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request);
  let details = null;
  if (body?.details && typeof body.details === 'object' && !Array.isArray(body.details)) {
    const { fields } = setupOf(user);
    details = { ...(lead.details ?? {}) };
    for (const [k, v] of Object.entries(body.details).slice(0, 40)) {
      const key = text(k, 60), value = text(String(v ?? ''), 500);
      if (!key) continue;
      // Only new values are checked, so an old value that doesn't fit a field's type never blocks saving.
      const problem = value === details[key] ? null : checkValue(fields.find(f => f.label === key), value);
      if (problem) return fail(problem);
      if (value) details[key] = value; else delete details[key];
    }
    if (Object.keys(details).length > 40) return fail('A lead can have up to 40 details.');
  }
  let account = { set: false, id: null };
  if (body?.accountId !== undefined) {
    if (body.accountId !== null && !(await findAccount(user, body.accountId))) return fail('That account was not found.');
    account = { set: true, id: body.accountId };
  } else if (body?.accountName !== undefined) {
    account = { set: true, id: cleanAccountName(body.accountName) ? await accountByName(user, body.accountName) : null };
  }
  const assigning = body?.assignTo !== undefined;
  if (assigning) {
    if (!leadsOthers(user)) return fail('Only admins and managers can assign leads.', 403);
    if (!user.access.features.team) return fail(`Assigning leads is part of the ${PLAN_NAMES.team} plan.`, 402);
    if (body.assignTo === null && !isAdmin(user)) return fail('Only admins can leave a lead unassigned.', 403);
    if (body.assignTo !== null && !(await assignable(user, body.assignTo))) return fail('You can assign only to active people in your team.');
  }
  await query(
    `UPDATE leads SET assigned_to = CASE WHEN $3 THEN $4::uuid ELSE assigned_to END,
                      name = COALESCE(NULLIF($5, ''), name),
                      tags = CASE WHEN $6 THEN $7::jsonb ELSE tags END,
                      source = CASE WHEN $8 THEN $9 ELSE source END,
                      details = COALESCE($10::jsonb, details),
                      account_id = CASE WHEN $11 THEN $12::uuid ELSE account_id END,
                      job_title = CASE WHEN $13 THEN NULLIF($14, '') ELSE job_title END,
                      updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [lead.id, user.companyId, assigning, body?.assignTo ?? null, text(body?.name, 160),
      body?.tags !== undefined, JSON.stringify(cleanTags(body?.tags)), body?.source !== undefined, cleanSource(body?.source), details && JSON.stringify(details),
      account.set, account.id, body?.jobTitle !== undefined, text(body?.jobTitle, 80)],
  );
  const saved = await findLead(user, lead.id);
  if (assigning && body.assignTo !== lead.assignedTo) audit(user, 'lead.assign', `${lead.name}: ${lead.assignedName ?? 'nobody'} → ${saved?.assignedName ?? 'nobody'}`, lead.id);
  return json({ lead: maskLead(user, saved) });
}, { requires: 'active' });

// Needs the "can delete" permission (owners and admins always have it).
export const DELETE = route(async ({ user, params }) => {
  if (!user.perms.delete) return fail('You don’t have permission to delete leads. Ask an admin.', 403);
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  await query('DELETE FROM leads WHERE id = $1 AND company_id = $2', [lead.id, user.companyId]);
  audit(user, 'lead.delete', `${lead.name} (${lead.phone})`, lead.id);
  return json({ ok: true });
});
