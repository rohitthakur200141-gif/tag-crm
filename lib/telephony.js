import 'server-only';
import crypto from 'node:crypto';
import { query } from './db';
import { intlNumber } from './placeholders';

// Click-to-call through a cloud telephony provider: the provider rings the salesperson's phone first,
// then connects the lead, records the call, and tells us the result at /api/hooks/telephony/<token>.
// Providers can only reach a public address, so this works once TAG CRM is hosted (not on localhost).

const plus = phone => '+' + intlNumber(phone);
const form = obj => new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null)).toString();
const basic = (u, p) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');

export async function placeCall(channel, { agentPhone, leadPhone, callbackUrl }) {
  const s = channel.settings, k = channel.secrets;
  try {
    if (s.provider === 'exotel') {
      const host = s.subdomain || 'api.exotel.com';
      const r = await fetch(`https://${host}/v1/Accounts/${encodeURIComponent(s.accountSid)}/Calls/connect.json`, {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { authorization: basic(k.apiKey ?? '', k.apiToken), 'content-type': 'application/x-www-form-urlencoded' },
        body: form({ From: plus(agentPhone), To: plus(leadPhone), CallerId: s.callerId, Record: 'true', StatusCallback: callbackUrl, 'StatusCallbackEvents[0]': 'terminal' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, error: `Exotel said: ${d?.RestException?.Message ?? r.status}` };
      return { ok: true, id: d?.Call?.Sid };
    }
    if (s.provider === 'twilio') {
      const twiml = `<Response><Dial callerId="${s.callerId}" record="record-from-answer" recordingStatusCallback="${callbackUrl}?kind=recording"><Number>${plus(leadPhone)}</Number></Dial></Response>`;
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(s.accountSid)}/Calls.json`, {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { authorization: basic(s.accountSid, k.apiToken), 'content-type': 'application/x-www-form-urlencoded' },
        body: form({ To: plus(agentPhone), From: s.callerId, Twiml: twiml, StatusCallback: callbackUrl, StatusCallbackEvent: 'completed' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, error: `Twilio said: ${d?.message ?? r.status}` };
      return { ok: true, id: d?.sid };
    }
    return { ok: false, error: 'Choose a calling provider in Connect apps → WhatsApp, email & SMS.' };
  } catch (e) { return { ok: false, error: 'Could not reach the calling provider: ' + (e?.message ?? e) }; }
}

// Twilio signs each callback with the auth token: HMAC-SHA1 of the full URL plus the sorted form fields.
export function twilioSignatureOk(authToken, url, params, signature) {
  if (!signature || !authToken) return false;
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('');
  const expected = crypto.createHmac('sha1', authToken).update(data).digest('base64');
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Reads a provider's call result into { callId, status, duration, recordingUrl }.
export function readCallback(provider, p, kind) {
  if (provider === 'twilio') {
    if (kind === 'recording') return { callId: p.CallSid, recordingUrl: p.RecordingUrl ? p.RecordingUrl + '.mp3' : null };
    return { callId: p.CallSid, status: p.CallStatus, duration: Number(p.CallDuration) || null };
  }
  return { callId: p.CallSid, status: p.Status, duration: Number(p.ConversationDuration ?? p.DialCallDuration) || null, recordingUrl: p.RecordingUrl || null };
}

// Recordings are fetched by the server (they need the provider's login), only from the provider's own sites.
export function recordingRequest(channel, url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname;
  const s = channel.settings, k = channel.secrets;
  if (s.provider === 'twilio' && (host === 'api.twilio.com' || host.endsWith('.twilio.com'))) return { url: u.href, headers: { authorization: basic(s.accountSid, k.apiToken) } };
  if (s.provider === 'exotel' && (host.endsWith('.exotel.com') || host.endsWith('.exotel.in'))) return { url: u.href, headers: { authorization: basic(k.apiKey ?? '', k.apiToken) } };
  if (s.provider === 'exotel' && host.endsWith('.amazonaws.com') && u.pathname.includes('exotel')) return { url: u.href, headers: {} };
  return null;
}

export async function saveCallResult(companyId, r) {
  if (!r.callId) return null;
  const done = r.status && ['completed', 'failed', 'busy', 'no-answer', 'canceled', 'no_answer'].includes(String(r.status).toLowerCase());
  const { rows: [call] } = await query(
    `UPDATE phone_calls SET status = COALESCE($3, status), duration_sec = COALESCE($4, duration_sec), recording_url = COALESCE($5, recording_url),
                            ended_at = CASE WHEN $6 THEN COALESCE(ended_at, now()) ELSE ended_at END
      WHERE company_id = $1 AND provider_call_id = $2
      RETURNING id, lead_id AS "leadId", user_id AS "userId", status, duration_sec AS "durationSec", recording_url IS NOT NULL AS "hasRecording"`,
    [companyId, String(r.callId).slice(0, 100), r.status ? String(r.status).toLowerCase().slice(0, 30) : null, r.duration, r.recordingUrl, Boolean(done)]);
  return call ?? null;
}
