import { transaction } from '@/lib/db';
import { leadsOthers, seesAll, visibleIds } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { parseMoney } from '@/lib/deals';
import { isId } from '@/lib/sales';

// PUT { month: 'YYYY-MM', targets: { userId: amount } }: owners and admins set anyone's monthly target, managers their teams'. 0 or empty removes one.
export const PUT = route(async ({ request, user }) => {
  if (!leadsOthers(user)) return fail('Only admins and managers can set targets.', 403);
  const body = await readBody(request);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body?.month ?? '')) return fail('Choose a month.');
  const entries = Object.entries(body?.targets ?? {}).slice(0, 500);
  for (const [id, raw] of entries) {
    if (!isId(id)) return fail('Unknown team member.');
    if (!seesAll(user) && !visibleIds(user).includes(id)) return fail('You can set targets only for your team.', 403);
    if (parseMoney(raw) === null) return fail('Enter targets in rupees, like 500000 or 5 lakh.');
  }
  await transaction(async q => {
    for (const [id, raw] of entries) {
      const amount = parseMoney(raw);
      const { rows: [member] } = await q('SELECT id FROM users WHERE id = $1 AND company_id = $2', [id, user.companyId]);
      if (!member) continue;
      if (!amount) await q('DELETE FROM targets WHERE user_id = $1 AND month = $2::date', [id, body.month + '-01']);
      else await q(`INSERT INTO targets (company_id, user_id, month, amount) VALUES ($1, $2, $3::date, $4)
                     ON CONFLICT (user_id, month) DO UPDATE SET amount = EXCLUDED.amount`, [user.companyId, id, body.month + '-01', amount]);
    }
  });
  return json({ ok: true });
}, { requires: 'active' });
