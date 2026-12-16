import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { route, json, parseDate } from '@/lib/api';
import { namesOfType, setupOf } from '@/lib/industries';

// Dashboard numbers. Admins see the company; agents see their own work.
export const GET = route(async ({ request, user }) => {
  const params = new URL(request.url).searchParams;
  const mine = params.get('scope') === 'mine';
  const everyone = seesAll(user) && !mine;
  const ids = mine ? [user.id] : visibleIds(user);
  // "Today" starts at the caller's local midnight, sent by the browser.
  const since = parseDate(params.get('since')) || new Date(Date.now() - 864e5);
  const { stages } = setupOf(user);
  const { rows: [leads] } = await query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = ANY($4::text[]))::int AS fresh,
            count(*) FILTER (WHERE next_call_at <= now())::int AS due,
            count(*) FILTER (WHERE status = ANY($5::text[]))::int AS hot,
            count(*) FILTER (WHERE status = ANY($6::text[]))::int AS won
       FROM leads WHERE company_id = $1 AND ($2 OR assigned_to = ANY($3::uuid[]))`,
    [user.companyId, everyone, ids, namesOfType(stages, 'new'), namesOfType(stages, 'positive', 'meeting'), namesOfType(stages, 'won')],
  );
  const { rows: [calls] } = await query(
    `SELECT count(*)::int AS today,
            count(*) FILTER (WHERE NOT (status = ANY($5::text[])))::int AS connected
       FROM call_logs WHERE company_id = $1 AND ($2 OR user_id = ANY($3::uuid[])) AND created_at >= $4`,
    [user.companyId, everyone, ids, since, namesOfType(stages, 'noanswer', 'invalid')],
  );
  // Today's call target: your own, or the sum for everyone you see.
  const { rows: [t] } = await query(`SELECT sum(daily_call_target)::int AS target FROM users WHERE company_id = $1 AND active AND ($2 OR id = ANY($3::uuid[]))`,
    [user.companyId, everyone, ids]);
  return json({ ...leads, callsToday: calls.today, connectedToday: calls.connected, callTarget: t.target });
});
