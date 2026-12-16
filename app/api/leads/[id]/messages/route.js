import { query } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail, readBody, text } from '@/lib/api';
import { findTemplate, leadForSending, sendToLead } from '@/lib/messaging';
import { audit } from '@/lib/audit';

// GET: the lead's messages (both ways), cloud calls and drips, newest first.
export const GET = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const [messages, calls, drips] = await Promise.all([
    query(`SELECT m.id, m.channel, m.direction, m.subject, m.body, m.status, m.error, m.created_at AS "createdAt", u.name AS "by", a.name AS "automation"
             FROM messages m LEFT JOIN users u ON u.id = m.user_id LEFT JOIN automations a ON a.id = m.automation_id
            WHERE m.lead_id = $1 AND m.company_id = $2 ORDER BY m.created_at DESC LIMIT 300`, [lead.id, user.companyId]),
    query(`SELECT p.id, p.provider, p.status, p.duration_sec AS "durationSec", p.recording_url IS NOT NULL AS "hasRecording", p.created_at AS "createdAt", u.name AS "by"
             FROM phone_calls p LEFT JOIN users u ON u.id = p.user_id
            WHERE p.lead_id = $1 AND p.company_id = $2 ORDER BY p.created_at DESC LIMIT 100`, [lead.id, user.companyId]),
    query(`SELECT e.sequence_id AS "sequenceId", s.name, e.step, e.status, e.stop_reason AS "stopReason", e.next_at AS "nextAt", jsonb_array_length(s.steps) AS steps
             FROM enrollments e JOIN sequences s ON s.id = e.sequence_id
            WHERE e.lead_id = $1 AND e.company_id = $2 ORDER BY e.started_at DESC`, [lead.id, user.companyId]),
  ]);
  return json({ messages: messages.rows, calls: calls.rows, drips: drips.rows });
});

// POST { channel, templateId?, body?, subject?, manual? }: send to this lead now.
// manual (WhatsApp): you send it from your own WhatsApp; it is only recorded here, and the wa.me link comes back.
export const POST = route(async ({ request, user, params }) => {
  const found = await findLead(user, params.id);
  if (!found) return fail('Lead not found.', 404);
  const body = await readBody(request) ?? {};
  if (!['whatsapp', 'email', 'sms'].includes(body.channel)) return fail('Choose WhatsApp, email or SMS.');
  let template = null;
  if (body.templateId) {
    template = await findTemplate(user.companyId, body.templateId);
    if (!template || template.channel !== body.channel) return fail('That template was not found.');
  }
  const lead = await leadForSending(user.companyId, found.id);
  const r = await sendToLead(user.companyId, lead, {
    channel: body.channel, template, userId: user.id, confirmed: body.confirmed === true, agentName: user.name, agentPhone: user.phone, manual: body.manual === true,
    body: body.body !== undefined ? text(body.body, 4000) : undefined, subject: body.subject !== undefined ? text(body.subject, 200) : undefined,
  });
  if (r.needsConfirm) return json({ error: r.error, needsConfirm: true }, 409);
  if (!r.ok) return fail(r.error, 400);
  // The wa.me link carries the number, so for people who see hidden numbers it counts as a reveal.
  if (r.link && !user.perms.seePhones) audit(user, 'lead.reveal_phone', `${lead.name} (WhatsApp)`, lead.id);
  return json({ message: r.message, link: r.link }, 201);
}, { requires: 'active' });
