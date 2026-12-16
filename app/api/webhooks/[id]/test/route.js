import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { testWebhook } from '@/lib/webhooks';
import { isId } from '@/lib/sales';

export const POST = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Webhook not found.', 404);
  const { rows: [w] } = await query('SELECT id, url, secret FROM webhooks WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!w) return fail('Webhook not found.', 404);
  const r = await testWebhook(w);
  return json(r);
}, { auth: 'admin', requires: 'active' });
