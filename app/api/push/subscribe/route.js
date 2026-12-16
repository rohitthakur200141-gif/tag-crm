import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { saveSubscription } from '@/lib/push';

// GET: this person's devices with notifications on. POST { subscription }: turn them on for this device.
// DELETE { endpoint }: turn them off for one device.
export const GET = route(async ({ user }) => {
  const { rows } = await query('SELECT id, endpoint, user_agent AS "userAgent", created_at AS "createdAt", last_ok_at AS "lastOkAt" FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC', [user.id]);
  return json({ devices: rows.map(({ endpoint, ...d }) => ({ ...d, endpointEnd: endpoint.slice(-12) })) });
}, { anyPlan: true });

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  if (!(await saveSubscription(user, body?.subscription, request.headers.get('user-agent')))) return fail('This browser sent an invalid notification subscription.');
  return json({ ok: true }, 201);
}, { anyPlan: true });

export const DELETE = route(async ({ request, user }) => {
  const body = await readBody(request);
  const { rowCount } = await query('DELETE FROM push_subscriptions WHERE user_id = $1 AND (endpoint = $2 OR id::text = $3)', [user.id, String(body?.endpoint ?? ''), String(body?.id ?? '')]);
  return json({ ok: true, removed: rowCount });
}, { anyPlan: true });
