import { query, transaction } from '@/lib/db';
import { findLead, maskLead } from '@/lib/leads';
import { route, json, fail, readBody, text, parseDate } from '@/lib/api';
import { setupOf, stageNames, typeOf } from '@/lib/industries';
import { fireAutomations } from '@/lib/automations';
import { fireWebhooks, leadPayload } from '@/lib/webhooks';

// Call history for one lead, newest first.
export const GET = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const { rows } = await query(
    `SELECT c.id, c.status, c.notes, c.next_call_at AS "nextCallAt", c.duration_sec AS "durationSec", c.created_at AS "createdAt", u.name AS "by"
       FROM call_logs c LEFT JOIN users u ON u.id = c.user_id
      WHERE c.lead_id = $1 AND c.company_id = $2 ORDER BY c.created_at DESC LIMIT 500`,
    [lead.id, user.companyId],
  );
  return json({ calls: rows });
});

// Log a call: POST { status, notes, nextCallAt, durationSec? }. Updates the lead's status and next callback.
export const POST = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request);
  if (!stageNames(setupOf(user).stages).includes(body?.status)) return fail('Choose a call outcome.');
  const next = parseDate(body.nextCallAt);
  if (next === undefined) return fail('The callback date is not valid.');
  const notes = text(body.notes, 5000);
  const seconds = Number(body.durationSec);
  const duration = Number.isInteger(seconds) && seconds > 0 && seconds <= 6 * 3600 ? seconds : null;

  await transaction(async q => {
    await q(
      `INSERT INTO call_logs (company_id, lead_id, user_id, status, notes, next_call_at, duration_sec) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [user.companyId, lead.id, user.id, body.status, notes, next, duration],
    );
    await q(
      'UPDATE leads SET status = $3, next_call_at = $4, updated_at = now() WHERE id = $1 AND company_id = $2',
      [lead.id, user.companyId, body.status, next],
    );
  });
  const updated = await findLead(user, lead.id);
  if (body.status !== lead.status) {
    fireWebhooks(user.companyId, 'lead.stage_changed', { ...leadPayload(updated), from: lead.status, to: body.status, by: user.name, notes });
    fireAutomations(user.companyId, 'stage_changed', { leadId: lead.id, data: { from: lead.status, to: body.status } });
  }
  // "Didn't answer N times": count this lead's unanswered calls, so a rule for N runs exactly once.
  const { stages } = setupOf(user);
  if (typeOf(stages, body.status) === 'noanswer') {
    const { rows: [{ count }] } = await query('SELECT count(*)::int AS count FROM call_logs WHERE lead_id = $1 AND status = ANY($2::text[])',
      [lead.id, stages.filter(s => s.type === 'noanswer').map(s => s.name)]);
    fireAutomations(user.companyId, 'no_answer', { leadId: lead.id, data: { count }, key: 'na:' + count });
  }
  return json({ lead: maskLead(user, updated) }, 201);
}, { requires: 'active' });
