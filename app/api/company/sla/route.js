import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';

// GET / PUT { minutes: 5–1440 | null }: alert managers and admins when a new lead isn't called within this many minutes.
export const GET = route(async ({ user }) => {
  const { rows: [c] } = await query('SELECT sla_minutes AS minutes FROM companies WHERE id = $1', [user.companyId]);
  return json(c);
}, { auth: 'admin', anyPlan: true });

export const PUT = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const m = body.minutes === null || body.minutes === '' ? null : Math.round(Number(body.minutes));
  if (m !== null && (!Number.isFinite(m) || m < 5 || m > 1440)) return fail('Choose between 5 minutes and 24 hours.');
  await query('UPDATE companies SET sla_minutes = $2 WHERE id = $1', [user.companyId, m]);
  audit(user, 'settings.change', m ? `Response-time alert after ${m} minutes` : 'Response-time alert off');
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });
