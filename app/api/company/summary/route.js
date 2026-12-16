import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { SUMMARY_MODES } from '@/lib/summary';

// The daily / weekly email summary to owners and admins. GET / PUT { mode: off|daily|weekly, hour: 0–23 }.
export const GET = route(async ({ user }) => {
  const { rows: [c] } = await query('SELECT summary_mode AS mode, summary_hour AS hour, summary_sent_on AS "lastSent" FROM companies WHERE id = $1', [user.companyId]);
  return json(c);
}, { auth: 'admin', anyPlan: true });

export const PUT = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  if (!SUMMARY_MODES.includes(body.mode)) return fail('Choose daily, weekly or off.');
  const hour = Math.round(Number(body.hour));
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return fail('Choose a time.');
  await query('UPDATE companies SET summary_mode = $2, summary_hour = $3 WHERE id = $1', [user.companyId, body.mode, hour]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });
