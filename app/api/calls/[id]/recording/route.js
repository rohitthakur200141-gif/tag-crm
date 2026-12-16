import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { route, fail } from '@/lib/api';
import { loadChannel } from '@/lib/channels';
import { recordingRequest } from '@/lib/telephony';
import { isId } from '@/lib/sales';

// GET: plays a call recording. Fetched by the server, because the provider needs the company's login.
export const GET = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Not found.', 404);
  const { rows: [c] } = await query(
    `SELECT p.recording_url AS url FROM phone_calls p LEFT JOIN leads l ON l.id = p.lead_id
      WHERE p.id = $1 AND p.company_id = $2 AND ($3 OR p.user_id = ANY($4::uuid[]) OR l.assigned_to = ANY($4::uuid[]))`,
    [params.id, user.companyId, seesAll(user), visibleIds(user)]);
  if (!c?.url) return fail('No recording for this call.', 404);
  const req = recordingRequest(await loadChannel(user.companyId, 'telephony'), c.url);
  if (!req) return fail('This recording can’t be played here.', 404);
  const r = await fetch(req.url, { headers: req.headers, redirect: 'follow', signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r?.ok) return fail('The provider did not return the recording.', 502);
  return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'audio/mpeg', 'cache-control': 'private, max-age=600' } });
});
