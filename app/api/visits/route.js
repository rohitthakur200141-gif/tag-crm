import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { VISIT_COLUMNS, VISIT_FROM, VISIT_VISIBLE, findVisit, moveToMeeting, readVisit, visitArgs } from '@/lib/realty';
import { assignable, findLead, maskLeads } from '@/lib/leads';
import { isId } from '@/lib/sales';
import { clashResponse, findClash } from '@/lib/busy';

// GET ?from=ISO&to=ISO | ?leadId= &mine=1 &projectId=: site visits you can see.
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const leadId = sp.get('leadId'), projectId = sp.get('projectId');
  if ((leadId && !isId(leadId)) || (projectId && !isId(projectId))) return fail('Not found.', 404);
  const from = sp.get('from') ? new Date(sp.get('from')) : null, to = sp.get('to') ? new Date(sp.get('to')) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) return fail('Choose valid dates.');
  const { rows } = await query(
    `SELECT ${VISIT_COLUMNS} FROM ${VISIT_FROM} WHERE ${VISIT_VISIBLE}
        AND ($4::uuid IS NULL OR v.lead_id = $4) AND ($5::uuid IS NULL OR v.project_id = $5)
        AND ($6::timestamptz IS NULL OR v.scheduled_at >= $6) AND ($7::timestamptz IS NULL OR v.scheduled_at < $7)
        AND (NOT $8 OR v.user_id = $9)
      ORDER BY v.scheduled_at ${leadId ? 'DESC' : ''} LIMIT 1000`,
    [...visitArgs(user), leadId || null, projectId || null, from?.toISOString() ?? null, to?.toISOString() ?? null, sp.get('mine') === '1', user.id]);
  return json({ visits: maskLeads(user, rows, 'leadPhone') });
}, { anyPlan: true });

// POST { leadId, scheduledAt, projectId?, userId? (who hosts it), pickup?, pickupAddress?, notes? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const lead = await findLead(user, body.leadId);
  if (!lead) return fail('That lead was not found.');
  const r = await readVisit(user, body, { creating: true });
  if (r.error) return fail(r.error);
  let host = user.id;
  if (body.userId && body.userId !== user.id) {
    if (!(await assignable(user, body.userId))) return fail('Choose someone active in your team to host it.');
    host = body.userId;
  }
  const v = r.values;
  // allowClash: two buyers shown the same site together.
  const clash = body.allowClash !== true && await findClash(user, { userId: host, at: v.scheduled_at, leadId: lead.id });
  if (clash) return clashResponse(user, clash);
  const { rows: [{ id }] } = await query(
    `INSERT INTO site_visits (company_id, lead_id, project_id, user_id, scheduled_at, pickup, pickup_address, notes, created_by, place_lat, place_lng)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [user.companyId, lead.id, v.project_id ?? null, host, v.scheduled_at, v.pickup ?? false, v.pickup ? v.pickup_address ?? '' : '', v.notes ?? '', user.id, v.place_lat ?? null, v.place_lng ?? null]);
  if (v.project_id) await query('UPDATE leads SET project_id = COALESCE(project_id, $2) WHERE id = $1', [lead.id, v.project_id]);
  const leadMoved = await moveToMeeting(user, lead.id);
  const visit = await findVisit(user, id);
  if (host !== user.id) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
    [user.companyId, host, lead.id, `${user.name} booked a site visit for you: ${lead.name}${visit.projectName ? `, ${visit.projectName}` : ''}, ${new Date(v.scheduled_at).toLocaleString('en-IN', { timeZone: user.timeZone || 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`]);
  return json({ visit: maskLeads(user, [visit], 'leadPhone')[0], leadMoved }, 201);
}, { requires: 'active' });
