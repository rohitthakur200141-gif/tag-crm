import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { WEBHOOK_EVENTS, checkWebhookUrl, newSecret } from '@/lib/webhooks';

const COLS = `id, url, events, secret, enabled, last_status AS "lastStatus", last_error AS "lastError", last_at AS "lastAt", created_at AS "createdAt"`;

export const GET = route(async ({ user }) => {
  const { rows } = await query(`SELECT ${COLS} FROM webhooks WHERE company_id = $1 ORDER BY created_at`, [user.companyId]);
  return json({ webhooks: rows, events: WEBHOOK_EVENTS });
}, { auth: 'admin', anyPlan: true });

// POST { url, events }
export const POST = route(async ({ request, user }) => {
  const b = await readBody(request) ?? {};
  const url = String(b.url ?? '').trim().slice(0, 500);
  const problem = await checkWebhookUrl(url);
  if (problem) return fail(problem);
  const events = WEBHOOK_EVENTS.map(e => e.id).filter(id => (b.events ?? []).includes(id));
  if (!events.length) return fail('Choose at least one event.');
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM webhooks WHERE company_id = $1', [user.companyId]);
  if (n >= 10) return fail('You can have up to 10 webhooks.');
  const { rows: [w] } = await query(`INSERT INTO webhooks (company_id, url, events, secret) VALUES ($1, $2, $3::jsonb, $4) RETURNING ${COLS}`,
    [user.companyId, url, JSON.stringify(events), newSecret()]);
  return json({ webhook: w });
}, { auth: 'admin', requires: 'active' });
