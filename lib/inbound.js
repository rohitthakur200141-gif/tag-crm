import 'server-only';
import { query } from './db';
import { phoneKey } from './api';
import { companyContext, pickAssignee } from './assign';
import { newStage, setupOf } from './industries';
import { fireAutomations, stopOnReply } from './automations';
import { fireWebhooks, leadPayload } from './webhooks';
import { pushLater } from './push';

const STATUS = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' };

function textOf(m) {
  if (m.type === 'text') return m.text?.body ?? '';
  if (m.type === 'button') return m.button?.text ?? '';
  if (m.type === 'interactive') return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '';
  if (m.type === 'location') return `[Location] ${m.location?.name ?? ''} ${m.location?.latitude ?? ''},${m.location?.longitude ?? ''}`.trim();
  const caption = m[m.type]?.caption;
  return `[${m.type ?? 'message'}]${caption ? ' ' + caption : ''}`;
}

// The lead with this number, or a new one (a stranger messaged the business number).
async function leadFor(companyId, phone, profileName) {
  const key = phoneKey(phone);
  const { rows: [found] } = await query('SELECT id FROM leads WHERE company_id = $1 AND (phone_key = $2 OR $2 = ANY(alt_keys)) LIMIT 1', [companyId, key]);
  if (found) return { id: found.id, created: false };
  const ctx = await companyContext(companyId);
  if (!ctx) return null;
  const draft = { name: profileName || 'WhatsApp enquiry', source: 'WhatsApp', details: {} };
  const owner = await pickAssignee(ctx, draft);
  const { rows: [made] } = await query(
    `INSERT INTO leads (company_id, assigned_to, name, phone, phone_key, status, source, details, tags, next_call_at, callback_pushed_for)
     VALUES ($1, $2, $3, $4, $5, $6, 'WhatsApp', '{}'::jsonb, '[]'::jsonb, now(), now())
     ON CONFLICT (company_id, phone_key) DO UPDATE SET updated_at = leads.updated_at
     RETURNING id, name, phone, email, status, source, tags, details, created_at AS "createdAt", (SELECT name FROM users WHERE id = $2) AS "assignedName"`,
    [companyId, owner, draft.name.slice(0, 160), '+' + String(phone).replace(/\D/g, ''), key, newStage(setupOf(ctx).stages)]);
  fireWebhooks(companyId, 'lead.created', { ...leadPayload(made), via: 'WhatsApp' });
  fireAutomations(companyId, 'lead_created', { leadId: made.id });
  if (owner) pushLater([owner], { title: 'New lead on WhatsApp', body: made.name, url: `/?lead=${made.id}`, tag: 'l' + made.id });
  return { id: made.id, created: true };
}

// One delivery from Meta: replies from leads, and delivery/read updates for what we sent.
export async function receiveWhatsApp(companyId, body) {
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      for (const s of v.statuses ?? []) {
        if (!s?.id || !STATUS[s.status]) continue;
        await query(`UPDATE messages SET status = $3, error = $4 WHERE company_id = $1 AND provider_id = $2 AND direction = 'out'
                       AND NOT (status = 'read' AND $3 <> 'failed')`,
          [companyId, String(s.id).slice(0, 200), STATUS[s.status], s.errors?.[0]?.title ?? s.errors?.[0]?.message ?? null]);
      }
      const names = Object.fromEntries((v.contacts ?? []).map(c => [c.wa_id, c.profile?.name]));
      for (const m of (v.messages ?? []).slice(0, 50)) {
        if (!m?.from || !m.id) continue;
        const { rows: seen } = await query('SELECT 1 FROM messages WHERE company_id = $1 AND provider_id = $2', [companyId, String(m.id).slice(0, 200)]);
        if (seen.length) continue; // Meta sometimes delivers the same message twice
        const lead = await leadFor(companyId, m.from, names[m.from]);
        if (!lead) continue;
        const text = textOf(m).slice(0, 4000);
        await query(
          `INSERT INTO messages (company_id, lead_id, channel, direction, body, to_address, status, provider_id) VALUES ($1, $2, 'whatsapp', 'in', $3, $4, 'received', $5)`,
          [companyId, lead.id, text, m.from, String(m.id).slice(0, 200)]);
        await query('UPDATE leads SET last_reply_at = now(), updated_at = now() WHERE id = $1 AND company_id = $2', [lead.id, companyId]);
        await stopOnReply(lead.id);
        // "STOP" (or "unsubscribe") on its own: they withdrew consent, so drips stop and automatic messages aren't sent.
        if (/^\s*(stop|stop all|unsubscribe|opt ?out|band karo|mat bhejo)\s*[.!]?\s*$/i.test(text)) {
          await query(`UPDATE leads SET consent = 'withdrawn', consent_source = 'Replied STOP on WhatsApp', consent_at = now() WHERE id = $1 AND company_id = $2`, [lead.id, companyId]);
          await query(`UPDATE enrollments SET status = 'stopped', stop_reason = 'Asked not to be contacted', next_at = NULL WHERE lead_id = $1 AND company_id = $2 AND status = 'active'`, [lead.id, companyId]);
        }
        fireWebhooks(companyId, 'message.received', { leadId: lead.id, channel: 'whatsapp', from: m.from, body: text, newLead: lead.created });
        fireAutomations(companyId, 'replied', { leadId: lead.id });
      }
    }
  }
}
