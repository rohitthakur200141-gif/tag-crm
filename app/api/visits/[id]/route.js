import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findVisit, readVisit } from '@/lib/realty';
import { assignable, maskLeads } from '@/lib/leads';
import { leadsOthers } from '@/lib/auth';
import { fieldSettings } from '@/lib/field';
import { clashResponse, findClash } from '@/lib/busy';

// PATCH: reschedule (scheduledAt), change project / host / pickup / notes, or record what happened (status, outcome).
export const PATCH = route(async ({ request, user, params }) => {
  const visit = await findVisit(user, params.id);
  if (!visit) return fail('Visit not found.', 404);
  const body = await readBody(request) ?? {};
  const r = await readVisit(user, body);
  if (r.error) return fail(r.error);
  const v = r.values;
  if (body.userId !== undefined && body.userId !== visit.userId) {
    if (!body.userId || !(await assignable(user, body.userId))) return fail('Choose someone active in your team to host it.');
    v.user_id = body.userId;
  }
  // A new time means new reminders; a visit marked done gets its time stamped.
  // The company asks for a GPS check-in before a visit counts as done (leaders can still close it).
  if (v.status === 'done' && visit.status !== 'done' && !visit.arrivedAt && !leadsOthers(user)) {
    const field = await fieldSettings(user.companyId);
    if (field.on && field.required) return fail('Tap “I’ve arrived” at the visit first: your company asks for a GPS check-in.', 409);
  }
  const moved = v.scheduled_at && new Date(v.scheduled_at).getTime() !== new Date(visit.scheduledAt).getTime();
  if ((moved || v.user_id) && !['done', 'no_show', 'cancelled'].includes(v.status ?? (moved ? 'scheduled' : visit.status)) && body.allowClash !== true) {
    const clash = await findClash(user, { userId: v.user_id ?? visit.userId, at: v.scheduled_at ?? visit.scheduledAt, leadId: visit.leadId, visitId: visit.id });
    if (clash) return clashResponse(user, clash);
  }
  const sets = [], args = [visit.id, user.companyId];
  for (const k of ['scheduled_at', 'project_id', 'user_id', 'pickup', 'pickup_address', 'notes', 'status', 'outcome', 'place_lat', 'place_lng']) {
    if (v[k] !== undefined) { args.push(v[k]); sets.push(`${k} = $${args.length}`); }
  }
  if (moved) { sets.push('reminder_sent_at = NULL'); if (!v.status) sets.push(`status = CASE WHEN status = 'done' THEN status ELSE 'scheduled' END`); }
  if (v.status) sets.push(`done_at = ${v.status === 'done' ? 'COALESCE(done_at, now())' : 'NULL'}`);
  if (!sets.length) return json({ visit: maskLeads(user, [visit], 'leadPhone')[0] });
  await query(`UPDATE site_visits SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 AND company_id = $2`, args);
  if (v.status === 'done' && visit.status !== 'done') {
    await query('INSERT INTO call_logs (company_id, lead_id, user_id, status, notes) SELECT company_id, id, $2, status, $3 FROM leads WHERE id = $1',
      [visit.leadId, user.id, `Site visit done${visit.projectName ? ` at ${visit.projectName}` : ''}${v.outcome ? `: ${v.outcome}` : ''}.${v.notes ? ' ' + v.notes : ''}`]);
  }
  return json({ visit: maskLeads(user, [await findVisit(user, visit.id)], 'leadPhone')[0] });
}, { requires: 'active' });

export const DELETE = route(async ({ user, params }) => {
  const visit = await findVisit(user, params.id);
  if (!visit) return fail('Visit not found.', 404);
  await query('DELETE FROM site_visits WHERE id = $1 AND company_id = $2', [visit.id, user.companyId]);
  return json({ ok: true });
}, { requires: 'active' });
