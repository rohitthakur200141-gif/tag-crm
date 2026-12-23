import 'server-only';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { after } from 'next/server';
import { query } from './db';

export const WEBHOOK_EVENTS = [
  { id: 'lead.created', label: 'A new lead arrives (form, ad, portal, API)' },
  { id: 'leads.imported', label: 'Leads are imported from a file' },
  { id: 'lead.stage_changed', label: 'A lead moves to another stage' },
  { id: 'deal.won', label: 'A deal is won' },
  { id: 'deal.lost', label: 'A deal is lost' },
  { id: 'message.sent', label: 'A WhatsApp, email or SMS goes to a lead' },
  { id: 'message.received', label: 'A lead replies on WhatsApp' },
  { id: 'task.created', label: 'A task is created' },
  { id: 'task.completed', label: 'A task is marked done' },
  { id: 'call.completed', label: 'A cloud-telephony call ends (with duration and recording)' },
  { id: 'quote.accepted', label: 'A customer accepts a quotation' },
  { id: 'quote.rejected', label: 'A customer declines a quotation' },
  { id: 'invoice.issued', label: 'An invoice is issued' },
  { id: 'payment.received', label: 'A payment is recorded' },
  { id: 'ticket.created', label: 'A support ticket is raised' },
];

// Private, loopback and link-local addresses: a webhook must never reach inside our own network.
function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateAddress(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}
const allowPrivate = () => process.env.ALLOW_PRIVATE_WEBHOOKS === '1';

// Checks a webhook address before saving it and again before each send. Returns an error message or null.
export async function checkWebhookUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return 'Enter a full web address, starting with https://'; }
  if (url.username || url.password) return 'Leave the user name and password out of the address.';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && allowPrivate())) return 'The address must start with https://';
  if (allowPrivate()) return null;
  try {
    const found = await dns.lookup(url.hostname, { all: true });
    if (!found.length || found.some(x => privateAddress(x.address))) return 'That address points inside a private network.';
  } catch { return 'That address could not be found.'; }
  return null;
}

async function send(hook, event, data) {
  const body = JSON.stringify({ event, sentAt: new Date().toISOString(), data });
  const signature = 'sha256=' + crypto.createHmac('sha256', hook.secret).update(body).digest('hex');
  let status = null, error = null;
  try {
    const problem = await checkWebhookUrl(hook.url);
    if (problem) throw new Error(problem);
    const r = await fetch(hook.url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json', 'user-agent': 'TAG-CRM-Webhook/1', 'x-tag-event': event, 'x-tag-signature': signature },
      body,
    });
    status = r.status;
    if (r.status >= 300) error = `Answered ${r.status}`;
  } catch (e) { error = String(e?.message ?? e).slice(0, 200); }
  await query('UPDATE webhooks SET last_status = $2, last_error = $3, last_at = now() WHERE id = $1', [hook.id, status, error]).catch(() => {});
  return { status, error };
}

// Tells every webhook that wants this event, after the response has gone out. Never throws.
export function fireWebhooks(companyId, event, data) {
  const run = async () => {
    try {
      const { rows } = await query(`SELECT id, url, secret FROM webhooks WHERE company_id = $1 AND enabled AND events ? $2`, [companyId, event]);
      await Promise.all(rows.map(h => send(h, event, data)));
    } catch (e) { console.error('webhook', e); }
  };
  try { after(run); } catch { run(); }
}

export const testWebhook = hook => send(hook, 'test', { message: 'This is a test from TAG CRM.' });
export const newSecret = () => 'whsec_' + crypto.randomBytes(24).toString('base64url');

// A lead as other systems see it.
export const leadPayload = l => ({
  id: l.id, name: l.name, phone: l.phone, email: l.email ?? null, stage: l.status, chance: l.chance ?? null, source: l.source ?? null,
  tags: l.tags ?? [], details: l.details ?? {}, assignedTo: l.assignedName ?? null, createdAt: l.createdAt ?? null,
});
