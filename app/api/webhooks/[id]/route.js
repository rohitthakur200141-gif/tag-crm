import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { WEBHOOK_EVENTS } from '@/lib/webhooks';
import { isId } from '@/lib/sales';

// PATCH { enabled?, events? }
export const PATCH = route(async ({ request, user, params }) => {
  if (!isId(params.id)) return fail('Webhook not found.', 404);
  const b = await readBody(request) ?? {};
  const events = b.events === undefined ? null : WEBHOOK_EVENTS.map(e => e.id).filter(id => b.events.includes(id));
  if (events && !events.length) return fail('Choose at least one event.');
  const r = await query(`UPDATE webhooks SET enabled = COALESCE($3, enabled), events = COALESCE($4::jsonb, events) WHERE id = $1 AND company_id = $2`,
    [params.id, user.companyId, typeof b.enabled === 'boolean' ? b.enabled : null, events && JSON.stringify(events)]);
  return r.rowCount ? json({ ok: true }) : fail('Webhook not found.', 404);
}, { auth: 'admin', anyPlan: true });

export const DELETE = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Webhook not found.', 404);
  await query('DELETE FROM webhooks WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
