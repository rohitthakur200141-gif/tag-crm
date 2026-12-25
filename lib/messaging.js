import 'server-only';
import { query } from './db';
import { sendEmail, leadEmailConfigured } from './email';
import { isConnected, loadChannel } from './channels';
import { fillTemplate, intlNumber } from './placeholders';
import { fireWebhooks } from './webhooks';
import { isId } from './sales';
import { contactWarning } from './security-rules';

const GRAPH = 'https://graph.facebook.com/v21.0';
const devLog = () => process.env.NODE_ENV !== 'production' || process.env.EMAIL_LOG === '1';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// A lead with what sending needs: details for placeholders, its email, when it last replied, and who works it.
export async function leadForSending(companyId, leadId) {
  if (!isId(leadId)) return null;
  const { rows: [l] } = await query(
    `SELECT l.id, l.name, l.phone, l.email, l.status, l.source, l.details, l.tags, l.last_reply_at AS "lastReplyAt", l.assigned_to AS "assignedTo",
            u.name AS "agentName", u.phone AS "agentPhone", c.name AS "companyName", l.dnd, l.consent
       FROM leads l JOIN companies c ON c.id = l.company_id LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.id = $1 AND l.company_id = $2`, [leadId, companyId]);
  return l ?? null;
}

export async function findTemplate(companyId, id) {
  if (!isId(id)) return null;
  const { rows: [t] } = await query(
    `SELECT id, channel, name, subject, body, wa_name AS "waName", wa_language AS "waLanguage", params, dlt_id AS "dltId"
       FROM templates WHERE id = $1 AND company_id = $2`, [id, companyId]);
  return t ?? null;
}

function emailHtml(body, company) {
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#e8f1fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px"><tr><td style="padding:26px 28px;font-size:15px;line-height:1.6">
${esc(body).replace(/\n/g, '<br>')}
</td></tr></table><p style="font-size:12px;color:#687a97">${esc(company)}</p></td></tr></table></body></html>`;
}

async function whatsappSend(channel, lead, { template, body, vars }) {
  const to = intlNumber(lead.phone);
  let payload;
  if (template?.waName) {
    const params = (template.params ?? []).map(p => ({ type: 'text', text: fillTemplate(p, vars) || '-' }));
    payload = { messaging_product: 'whatsapp', to, type: 'template',
      template: { name: template.waName, language: { code: template.waLanguage || 'en' }, components: params.length ? [{ type: 'body', parameters: params }] : [] } };
  } else {
    // WhatsApp allows free text only within 24 hours of the lead's last message; after that, only approved templates.
    const open = lead.lastReplyAt && Date.now() - new Date(lead.lastReplyAt) < 24 * 36e5;
    if (!open) return { ok: false, error: 'WhatsApp only allows a typed message within 24 hours of the lead’s last reply. Use a template that Meta has approved.' };
    payload = { messaging_product: 'whatsapp', to, type: 'text', text: { body, preview_url: true } };
  }
  try {
    const r = await fetch(`${GRAPH}/${channel.settings.phoneNumberId}/messages`, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${channel.secrets.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: `WhatsApp said: ${d?.error?.message ?? r.status}` };
    return { ok: true, providerId: d?.messages?.[0]?.id ?? null };
  } catch (e) { return { ok: false, error: 'Could not reach WhatsApp: ' + (e?.message ?? e) }; }
}

async function emailSend(channel, lead, { subject, body, company }) {
  if (!lead.email) return { ok: false, error: 'This lead has no email address.' };
  const html = emailHtml(body, company);
  if (isConnected('email', channel)) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { authorization: `Bearer ${channel.secrets.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: channel.settings.from, to: [lead.email], subject, html, text: body, ...(channel.settings.replyTo ? { reply_to: channel.settings.replyTo } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, error: `Email service said: ${d?.message ?? r.status}` };
      return { ok: true, providerId: d?.id ?? null };
    } catch (e) { return { ok: false, error: 'Could not reach the email service: ' + (e?.message ?? e) }; }
  }
  if (!leadEmailConfigured() && !devLog()) return { ok: false, error: 'Email isn’t connected. An admin can connect it in Connect apps → WhatsApp, email & SMS.' };
  const r = await sendEmail({ to: lead.email, subject, html, text: body, toLead: true });
  return r.ok ? { ok: true, logged: Boolean(r.logged) } : { ok: false, error: 'The email could not be sent.' };
}

// MSG91 "Flow" API: the template's DLT/flow id, with the placeholders as VAR1, VAR2… in order.
async function smsSend(channel, lead, { template, vars }) {
  if (!template?.dltId) return { ok: false, error: 'SMS in India must use a DLT-approved template. Add its MSG91 template ID to this template.' };
  const recipient = { mobiles: intlNumber(lead.phone) };
  (template.params ?? []).forEach((p, i) => { recipient['VAR' + (i + 1)] = fillTemplate(p, vars); });
  try {
    const r = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { authkey: channel.secrets.authKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ template_id: template.dltId, short_url: '0', sender: channel.settings.senderId, recipients: [recipient] }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d?.type === 'error') return { ok: false, error: `SMS service said: ${d?.message ?? r.status}` };
    return { ok: true, providerId: d?.request_id ?? d?.message ?? null };
  } catch (e) { return { ok: false, error: 'Could not reach the SMS service: ' + (e?.message ?? e) }; }
}

// Sends one message to a lead and records it on the lead's timeline.
// opts: { channel, template?, body?, subject?, userId?, automationId?, manual?, automatic?, confirmed? }
// DND and withdrawn consent: automatic messages (automations, drips) are not sent; system messages (visit reminders)
// stop only when consent was withdrawn; a person sending by hand must confirm (confirmed: true) that the lead asked for it.
// manual: WhatsApp without the Business API: the person sends it from their own WhatsApp; we only record it.
// Returns { ok, message, error?, link? }.
export async function sendToLead(companyId, lead, opts) {
  const { channel: kind, template = null, userId = null, automationId = null, manual = false } = opts;
  const agent = { name: opts.agentName ?? lead.agentName, phone: opts.agentPhone ?? lead.agentPhone };
  const vars = { lead, agent, company: lead.companyName };
  const body = fillTemplate(opts.body ?? template?.body ?? '', vars).slice(0, 4000);
  const subject = kind === 'email' ? fillTemplate(opts.subject ?? template?.subject ?? '', vars).slice(0, 200) || `A message from ${lead.companyName}` : null;
  if (!body.trim() && !template?.waName) return { ok: false, error: 'The message is empty.' };
  const to = kind === 'email' ? lead.email : lead.phone;
  const warning = contactWarning(lead, kind);
  if (warning) {
    if (opts.automatic || automationId) return { ok: false, blocked: true, error: lead.consent === 'withdrawn' ? 'Not sent: they asked not to be contacted' : 'Not sent: the number is on DND' };
    if (!userId && lead.consent === 'withdrawn') return { ok: false, blocked: true, error: 'Not sent: they asked not to be contacted' };
    if (userId && !opts.confirmed) return { ok: false, needsConfirm: true, error: warning };
  }

  let result;
  const channel = await loadChannel(companyId, kind);
  if (kind === 'whatsapp') {
    if (manual || !isConnected('whatsapp', channel)) {
      if (!manual) result = { ok: false, error: 'WhatsApp Business isn’t connected, so this can’t go out by itself. Connect it in Connect apps → WhatsApp, email & SMS.' };
      else result = { ok: true, manual: true };
    } else result = await whatsappSend(channel, lead, { template, body, vars });
  } else if (kind === 'email') result = await emailSend(channel, lead, { subject, body, company: lead.companyName });
  else if (kind === 'sms') {
    result = isConnected('sms', channel) ? await smsSend(channel, lead, { template, vars })
      : devLog() ? (console.info(`\n[SMS not sent: no SMS provider connected]\nTo: ${lead.phone}\n${body}\n`), { ok: true, logged: true })
        : { ok: false, error: 'SMS isn’t connected. An admin can connect it in Connect apps → WhatsApp, email & SMS.' };
  } else return { ok: false, error: 'Unknown channel.' };

  const status = !result.ok ? 'failed' : result.manual ? 'manual' : result.logged ? 'logged' : 'sent';
  const { rows: [message] } = await query(
    `INSERT INTO messages (company_id, lead_id, user_id, channel, direction, template_id, subject, body, to_address, status, error, provider_id, automation_id)
     VALUES ($1, $2, $3, $4, 'out', $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id, channel, direction, subject, body, status, error, created_at AS "createdAt"`,
    [companyId, lead.id, userId, kind, template?.id ?? null, subject, body, to, status, result.error ?? null, result.providerId ?? null, automationId]);
  if (result.ok) fireWebhooks(companyId, 'message.sent', { leadId: lead.id, leadName: lead.name, channel: kind, body, status, automatic: Boolean(automationId) });
  const link = result.manual ? `https://wa.me/${intlNumber(lead.phone)}?text=${encodeURIComponent(body)}` : undefined;
  return { ok: result.ok, error: result.error, message, link };
}
