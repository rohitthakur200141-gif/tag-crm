import 'server-only';
import crypto from 'node:crypto';
import { query } from '@/lib/db';
import { captureLeads, logFailure, unpack } from '@/lib/capture';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';

// Where leads arrive from outside: website forms, ad platforms, portals, Zapier, Google Sheets and the API.
// The long random token in the address is what proves the sender is allowed. Leads are accepted even
// when the plan has ended, so none are lost; they show up once the plan is renewed.

export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, x-api-key', 'access-control-max-age': '86400' };
const answer = (data, status = 200) => Response.json(data, { status, headers: CORS });

async function findSource(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token ?? '')) return null;
  const { rows: [s] } = await query('SELECT * FROM lead_sources WHERE token = $1', [token]);
  return s ?? null;
}

// Reads JSON, form posts (urlencoded or multipart) and query-string deliveries.
async function readPayload(request, raw) {
  const type = request.headers.get('content-type') ?? '';
  const params = Object.fromEntries(new URL(request.url).searchParams);
  if (type.includes('multipart/form-data')) {
    const form = await request.formData();
    const o = {};
    for (const [k, v] of form) if (typeof v === 'string') o[k] = o[k] ? [].concat(o[k], v) : v;
    return { ...params, ...o };
  }
  const text = raw ?? '';
  if (!text.trim()) return params;
  if (type.includes('application/x-www-form-urlencoded')) return { ...params, ...Object.fromEntries(new URLSearchParams(text)) };
  try { return JSON.parse(text); } catch { return type.includes('json') ? undefined : { ...params, ...Object.fromEntries(new URLSearchParams(text)) }; }
}

const wantsPage = request => (request.headers.get('accept') ?? '').includes('text/html') && !(request.headers.get('content-type') ?? '').includes('json');
const thanks = (message, back) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Thank you</title>
  <style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f4f6fb;color:#081e4a}div{background:#fff;padding:32px 28px;border-radius:16px;max-width:420px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.08)}h1{font-size:22px;margin:0 0 8px}p{color:#64748b;margin:0 0 16px}a{color:#16377a}</style></head>
  <body><div><h1>Thank you!</h1><p>${message.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))}</p>${back ? `<a href="${back}">Go back</a>` : ''}</div></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8' } });

// The key can come in the address (/api/in/<key>) or, for tools like Make that ask for an "API key",
// in an X-API-Key or "Authorization: Bearer" header sent to /api/in.
export function keyFrom(request) {
  const h = request.headers;
  const bearer = (h.get('authorization') ?? '').match(/^\s*(?:bearer|token)\s+(\S+)/i)?.[1];
  return (h.get('x-api-key') ?? bearer ?? '').trim();
}

export async function handle(request, token, method) {
  try {
    const source = await findSource(token);
    if (!source) return answer({ error: 'Unknown address. Copy the address or API key again from TAG CRM → Lead sources.' }, 404);
    const url = new URL(request.url);

    // Facebook checks the address once when you connect it.
    if (method === 'GET' && url.searchParams.get('hub.mode') === 'subscribe') {
      const ok = source.kind === 'facebook' && url.searchParams.get('hub.verify_token') === source.secrets?.verifyToken;
      return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { headers: { 'content-type': 'text/plain' } }) : answer({ error: 'Verify token does not match.' }, 403);
    }
    if (method === 'GET' && source.kind !== 'justdial') return answer({ ok: true, source: source.name, hint: 'Send leads to this address with POST.' });
    if (!source.enabled) { await logFailure(source, 'Source is switched off'); return answer({ error: 'This lead source is switched off.' }, 410); }

    if (limited('in:' + source.id, 600, 1)) return answer({ error: 'Too many leads at once. Try again in a minute.' }, 429);
    if (source.kind === 'website' && limited(`in:${source.id}:${clientIp(request)}`, 8, 10)) return answer({ error: 'Too many tries. Please call us instead.' }, 429);

    const raw = method === 'POST' && !(request.headers.get('content-type') ?? '').includes('multipart') ? await request.text() : null;
    if (raw && raw.length > 1_000_000) return answer({ error: 'Too large.' }, 413);
    // Facebook signs deliveries with your app secret, when you've given it.
    if (source.kind === 'facebook' && source.secrets?.appSecret) {
      const sig = request.headers.get('x-hub-signature-256') ?? '';
      const want = 'sha256=' + crypto.createHmac('sha256', source.secrets.appSecret).update(raw ?? '').digest('hex');
      if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) {
        await logFailure(source, 'Facebook signature did not match');
        return answer({ error: 'Signature does not match.' }, 403);
      }
    }
    const body = await readPayload(request, raw);
    if (body === undefined) { await logFailure(source, 'Could not read the data (bad JSON)'); return answer({ error: 'Could not read the data. Send JSON or form fields.' }, 400); }

    // Website forms: a hidden field people never fill catches most spam bots.
    if (source.kind === 'website' && (body._hp || body.hp)) return wantsPage(request) ? thanks(source.settings?.thanks || 'We’ll call you soon.') : answer({ ok: true });

    const { items, test, error, status } = await unpack(source.kind, body, source);
    if (error) { await logFailure(source, error); return answer({ error }, status ?? 400); }
    if (!items.length) { await logFailure(source, 'No lead in the data'); return answer({ error: 'No lead in the data.' }, 400); }
    const result = await captureLeads(source, items, { test });

    if (source.kind === 'justdial') return new Response('RECEIVED', { headers: { 'content-type': 'text/plain' } });
    if (source.kind === 'website' && wantsPage(request)) {
      if (!result.added && !result.duplicates) return thanks('Please go back and enter a valid phone number.', request.headers.get('referer'));
      return thanks(source.settings?.thanks || 'We’ve got your details and will call you soon.');
    }
    const one = result.results.length === 1 ? result.results[0] : null;
    return answer({
      ok: result.added + result.duplicates > 0, added: result.added, duplicates: result.duplicates, invalid: result.invalid,
      ...(one ? { result: one.outcome, leadId: one.leadId ?? null, ...(one.outcome === 'invalid' ? { error: one.detail } : {}) } : {}),
    }, result.added + result.duplicates > 0 ? 200 : 422);
  } catch (e) {
    console.error(e);
    return answer({ error: 'Something went wrong. Please try again.' }, 500);
  }
}
