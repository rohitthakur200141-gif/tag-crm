import { query } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';
import { enroll } from '@/lib/automations';
import { isId } from '@/lib/sales';

// POST { sequenceId }: put this lead on a drip sequence by hand.
export const POST = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request);
  if (!isId(body?.sequenceId)) return fail('Choose a drip sequence.');
  const r = await enroll(user.companyId, body.sequenceId, lead.id);
  return r.ok ? json({ ok: true, name: r.name }, 201) : fail(r.error);
}, { requires: 'automation' });

// DELETE ?sequenceId=: stop a running drip for this lead.
export const DELETE = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const id = new URL(request.url).searchParams.get('sequenceId');
  if (!isId(id)) return fail('Choose a drip sequence.');
  await query(`UPDATE enrollments SET status = 'stopped', stop_reason = $3, next_at = NULL WHERE lead_id = $1 AND sequence_id = $2 AND status = 'active'`,
    [lead.id, id, `Stopped by ${user.name}`]);
  return json({ ok: true });
}, { requires: 'active' });
