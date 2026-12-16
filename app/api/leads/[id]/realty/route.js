import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findLead } from '@/lib/leads';
import { bookingsFor, findPartner, findProject } from '@/lib/realty';
import { setupOf } from '@/lib/industries';

// GET: the lead's project and partner, the units held for it, and its bookings (for the lead screen).
export const GET = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const [{ rows: [x] }, holds, bookings] = await Promise.all([
    query(`SELECT l.project_id AS "projectId", p.name AS "projectName", l.partner_id AS "partnerId", pt.name AS "partnerName"
             FROM leads l LEFT JOIN projects p ON p.id = l.project_id LEFT JOIN partners pt ON pt.id = l.partner_id WHERE l.id = $1`, [lead.id]),
    query(`SELECT u.id, u.number, t.name AS "towerName", p.name AS "projectName", u.price::float8 AS price, u.kind, u.hold_until AS "holdUntil"
             FROM units u JOIN towers t ON t.id = u.tower_id JOIN projects p ON p.id = u.project_id
            WHERE u.hold_lead_id = $1 AND u.status = 'hold' AND u.hold_until > now() ORDER BY u.hold_until`, [lead.id]),
    bookingsFor(user, { leadId: lead.id }),
  ]);
  return json({ ...x, holds: holds.rows, bookings: bookings.map(b => ({ id: b.id, number: b.number, dealId: b.dealId, unit: b.unit, total: b.total, status: b.status, bookingDate: b.bookingDate })) });
}, { anyPlan: true });

// PATCH { projectId?, partnerId? } (null clears). The project also goes into the lead's "Project" field, if the company has one.
export const PATCH = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request) ?? {};
  if (body.projectId !== undefined) {
    const p = body.projectId ? await findProject(user, body.projectId) : null;
    if (body.projectId && !p) return fail('Choose a project.');
    const field = setupOf(user).fields.find(f => f.label.toLowerCase() === 'project')?.label;
    await query(`UPDATE leads SET project_id = $2, details = CASE WHEN $3::text IS NULL THEN details WHEN $4::text IS NULL THEN details - $3 ELSE details || jsonb_build_object($3, $4) END,
                 updated_at = now() WHERE id = $1`, [lead.id, p?.id ?? null, field ?? null, p?.name ?? null]);
  }
  if (body.partnerId !== undefined) {
    const pt = body.partnerId ? await findPartner(user, body.partnerId) : null;
    if (body.partnerId && !pt) return fail('Choose a channel partner.');
    await query('UPDATE leads SET partner_id = $2, updated_at = now() WHERE id = $1', [lead.id, pt?.id ?? null]);
  }
  return json({ ok: true });
}, { requires: 'active' });
