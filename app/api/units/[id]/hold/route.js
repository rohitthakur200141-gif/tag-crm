import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findUnit, holdUnit, mayRelease } from '@/lib/realty';
import { findLead } from '@/lib/leads';
import { unitName } from '@/lib/realty-kinds';

// POST { leadId, hours }: keeps an available unit for one buyer for a while. It frees itself when the time is up.
export const POST = route(async ({ request, user, params }) => {
  const unit = await findUnit(user, params.id);
  if (!unit) return fail('Unit not found.', 404);
  const body = await readBody(request) ?? {};
  const lead = await findLead(user, body.leadId);
  if (!lead) return fail('Choose one of your leads.');
  const r = await holdUnit(user, unit, lead, Number(body.hours));
  if (r.error) return fail(r.error, 409);
  await query('INSERT INTO call_logs (company_id, lead_id, user_id, status, notes) VALUES ($1, $2, $3, $4, $5)',
    [user.companyId, lead.id, user.id, lead.status, `Held ${unit.projectName} ${unitName(unit)} for ${Number(body.hours) >= 48 ? Number(body.hours) / 24 + ' days' : '1 day'}.`]);
  return json({ unit: await findUnit(user, unit.id) });
}, { requires: 'active' });

// DELETE: lets the unit go before the time is up (whoever held it, managers and admins).
export const DELETE = route(async ({ user, params }) => {
  const unit = await findUnit(user, params.id);
  if (!unit) return fail('Unit not found.', 404);
  if (unit.status !== 'hold') return fail('This unit isn’t on hold.');
  if (!mayRelease(user, unit)) return fail(`Only ${unit.holdByName ?? 'whoever held it'} or an admin can release this hold.`, 403);
  await query(`UPDATE units SET status = 'available', hold_lead_id = NULL, hold_by = NULL, hold_until = NULL, updated_at = now() WHERE id = $1 AND status = 'hold'`, [unit.id]);
  return json({ unit: await findUnit(user, unit.id) });
}, { requires: 'active' });
