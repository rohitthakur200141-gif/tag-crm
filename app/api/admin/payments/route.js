import { route, json, text } from '@/lib/api';
import { payments } from '@/lib/admin-stats';
import { adminLog } from '@/lib/admin';

// GET ?q&status=paid|created|failed&page: every payment, the totals, twelve months, and who is on auto-pay. all=1: for Excel.
export const GET = route(async ({ request, user }) => {
  const p = new URL(request.url).searchParams, all = p.get('all') === '1';
  const found = await payments({ q: text(p.get('q'), 80), status: ['paid', 'created', 'failed'].includes(p.get('status')) ? p.get('status') : null, page: Math.max(0, Number.parseInt(p.get('page'), 10) || 0), all });
  if (all) await adminLog(user, 'export.payments', `Downloaded ${found.rows.length} payments`);
  return json(found);
}, { auth: 'platform' });
