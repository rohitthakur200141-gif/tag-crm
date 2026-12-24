import 'server-only';
import crypto from 'node:crypto';
import { query } from './db';
import { text } from './api';
import { leadEmailConfigured } from './email';

// What each connection needs. `secret` fields are stored but never sent back to the browser.
export const CHANNEL_FIELDS = {
  whatsapp: [
    { key: 'phoneNumberId', label: 'Phone number ID', required: true, hint: 'From Meta → WhatsApp → API setup' },
    { key: 'displayNumber', label: 'Your WhatsApp number', hint: 'Shown to your team, e.g. +91 98765 43210' },
    { key: 'token', label: 'Permanent access token', secret: true, required: true, hint: 'A System User token with whatsapp_business_messaging' },
    { key: 'appSecret', label: 'App secret', secret: true, hint: 'Lets TAG CRM check that replies really come from Meta' },
  ],
  email: [
    { key: 'from', label: 'Send from', required: true, hint: 'e.g. Priya at Sunrise Homes <priya@sunrisehomes.in>, on a domain verified in Resend' },
    { key: 'replyTo', label: 'Replies go to', hint: 'e.g. sales@sunrisehomes.in' },
    { key: 'apiKey', label: 'Resend API key', secret: true, required: true, hint: 'From resend.com → API keys' },
  ],
  sms: [
    { key: 'senderId', label: 'Sender ID (header)', required: true, hint: '6 letters, registered on DLT, e.g. SNRISE' },
    { key: 'authKey', label: 'MSG91 auth key', secret: true, required: true, hint: 'From msg91.com → API' },
  ],
  telephony: [
    { key: 'provider', label: 'Provider', required: true, options: [['exotel', 'Exotel'], ['twilio', 'Twilio']] },
    { key: 'accountSid', label: 'Account SID', required: true },
    { key: 'subdomain', label: 'Exotel API host', hint: 'Exotel only: api.exotel.com (Singapore) or api.in.exotel.com (Mumbai)' },
    { key: 'callerId', label: 'Number shown to leads', required: true, hint: 'Your ExoPhone or Twilio number' },
    { key: 'apiKey', label: 'API key', secret: true, hint: 'Exotel only' },
    { key: 'apiToken', label: 'API token / Auth token', secret: true, required: true },
  ],
};
export const CHANNEL_KINDS = Object.keys(CHANNEL_FIELDS);

const newToken = () => crypto.randomBytes(18).toString('base64url');

export async function loadChannel(companyId, kind) {
  const { rows: [row] } = await query('SELECT settings, secrets, inbound_token AS "inboundToken", enabled FROM channels WHERE company_id = $1 AND kind = $2', [companyId, kind]);
  return row ?? null;
}

export async function channelByToken(kind, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 60) return null;
  const { rows: [row] } = await query(
    'SELECT company_id AS "companyId", settings, secrets, enabled FROM channels WHERE kind = $1 AND inbound_token = $2', [kind, token]);
  return row ?? null;
}

// Connected = saved, switched on, and every required field filled in.
export function isConnected(kind, row) {
  if (!row?.enabled) return false;
  return CHANNEL_FIELDS[kind].filter(f => f.required).every(f => (f.secret ? row.secrets : row.settings)?.[f.key]);
}

// What the browser may see: settings, which secrets are set, and the callback address.
export function channelView(kind, row, base) {
  const fields = CHANNEL_FIELDS[kind];
  const values = {}, secretsSet = {};
  for (const f of fields) {
    if (f.secret) secretsSet[f.key] = Boolean(row?.secrets?.[f.key]);
    else values[f.key] = row?.settings?.[f.key] ?? '';
  }
  const view = { kind, saved: Boolean(row), enabled: row?.enabled ?? false, connected: isConnected(kind, row), values, secretsSet };
  if (row?.inboundToken && kind === 'whatsapp') { view.callbackUrl = `${base}/api/hooks/whatsapp/${row.inboundToken}`; view.verifyToken = row.settings.verifyToken; }
  if (row?.inboundToken && kind === 'telephony') view.callbackUrl = `${base}/api/hooks/telephony/${row.inboundToken}`;
  return view;
}

// Saves what an admin typed. Blank secret fields keep the saved secret. Returns { error } or { ok }.
export async function saveChannel(companyId, kind, body) {
  const fields = CHANNEL_FIELDS[kind];
  const old = await loadChannel(companyId, kind);
  const settings = { ...(old?.settings ?? {}) }, secrets = { ...(old?.secrets ?? {}) };
  for (const f of fields) {
    const raw = body?.values?.[f.key];
    if (raw === undefined) continue;
    const value = text(String(raw ?? ''), f.secret ? 600 : 200);
    if (f.options && value && !f.options.some(([id]) => id === value)) return { error: `Choose a ${f.label.toLowerCase()}.` };
    if (f.secret) { if (value) secrets[f.key] = value; else if (body?.clear?.includes(f.key)) delete secrets[f.key]; }
    else settings[f.key] = value;
  }
  if (kind === 'whatsapp' && settings.phoneNumberId && !/^\d{6,25}$/.test(settings.phoneNumberId)) return { error: 'The phone number ID is a long number from Meta.' };
  if (kind === 'sms' && settings.senderId && !/^[A-Za-z0-9]{3,11}$/.test(settings.senderId)) return { error: 'The sender ID is 6 letters, like SNRISE.' };
  if (kind === 'email' && settings.from && !/@[^\s@>]+\.[^\s@>]+/.test(settings.from)) return { error: 'Put an email address in “Send from”.' };
  if (kind === 'telephony' && settings.provider === 'exotel' && settings.subdomain && !/^api(\.in)?\.exotel\.com$/.test(settings.subdomain)) return { error: 'The Exotel host is api.exotel.com or api.in.exotel.com.' };
  if (kind === 'whatsapp') settings.verifyToken ||= newToken();
  const enabled = body?.enabled === undefined ? old?.enabled ?? true : Boolean(body.enabled);
  await query(
    `INSERT INTO channels (company_id, kind, settings, secrets, inbound_token, enabled) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
     ON CONFLICT (company_id, kind) DO UPDATE SET settings = EXCLUDED.settings, secrets = EXCLUDED.secrets, enabled = EXCLUDED.enabled,
       inbound_token = COALESCE(channels.inbound_token, EXCLUDED.inbound_token), updated_at = now()`,
    [companyId, kind, JSON.stringify(settings), JSON.stringify(secrets), newToken(), enabled]);
  return { ok: true };
}

// Which ways of reaching leads work right now, for buttons on the lead screen.
// Email also works through the server's own Resend key; without any, messages are only written to the log (development).
export async function channelStatus(companyId) {
  const { rows } = await query('SELECT kind, settings, secrets, enabled FROM channels WHERE company_id = $1', [companyId]);
  const by = Object.fromEntries(rows.map(r => [r.kind, r]));
  const dev = process.env.NODE_ENV !== 'production' || process.env.EMAIL_LOG === '1';
  return {
    whatsapp: isConnected('whatsapp', by.whatsapp),
    email: isConnected('email', by.email) || leadEmailConfigured(),
    emailTest: !isConnected('email', by.email) && !leadEmailConfigured() && dev,
    sms: isConnected('sms', by.sms),
    telephony: isConnected('telephony', by.telephony) ? by.telephony.settings.provider : null,
  };
}
