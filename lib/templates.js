import 'server-only';
import { text } from './api';
import { usedPlaceholders } from './placeholders';

export const TEMPLATE_COLUMNS = `t.id, t.channel, t.name, t.subject, t.body, t.wa_name AS "waName", t.wa_language AS "waLanguage", t.params,
  t.dlt_id AS "dltId", t.updated_at AS "updatedAt"`;

// Checks a template. For WhatsApp and SMS, `params` (the placeholders that fill {{1}}, {{2}}… / VAR1, VAR2…)
// default to the placeholders the text uses, in order. Returns { values } or { error }.
export function readTemplate(body, { creating = false } = {}) {
  const channel = body.channel;
  if (!['whatsapp', 'email', 'sms'].includes(channel)) return { error: 'Choose WhatsApp, email or SMS.' };
  const v = { channel };
  v.name = text(body.name, 80);
  if (!v.name) return { error: 'Give the template a name.' };
  v.body = text(body.body, 4000);
  if (!v.body) return { error: 'Write the message.' };
  v.subject = channel === 'email' ? text(body.subject, 200) : '';
  if (channel === 'email' && !v.subject) return { error: 'Emails need a subject.' };
  v.waName = channel === 'whatsapp' ? text(body.waName ?? '', 120).toLowerCase() || null : null;
  if (v.waName && !/^[a-z0-9_]+$/.test(v.waName)) return { error: 'The Meta template name uses only small letters, numbers and _ (like site_visit_followup).' };
  v.waLanguage = /^[a-z]{2}(_[A-Z]{2})?$/.test(body.waLanguage ?? '') ? body.waLanguage : 'en';
  v.dltId = channel === 'sms' ? text(body.dltId ?? '', 60) || null : null;
  const given = Array.isArray(body.params) ? body.params.map(p => text(String(p ?? ''), 40)).filter(p => /^\{[^{}]+\}$/.test(p)).slice(0, 10) : null;
  v.params = channel === 'email' ? [] : given && given.length ? given : usedPlaceholders(v.body).slice(0, 10);
  return { values: v, creating };
}
