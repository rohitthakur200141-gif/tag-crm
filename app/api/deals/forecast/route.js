import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { route, json, fail } from '@/lib/api';
import { dealSetupOf } from '@/lib/deals';

// GET ?month=YYYY-MM (default: this month in the company's time zone).
// Per person: target, won this month, open deals expected to close this month (full and weighted by stage chance).
// Plus why deals were lost this month, and open deals with no close date.
export const GET = route(async ({ request, user }) => {
  const zone = user.timeZone || 'Asia/Kolkata';
  let month = new URL(request.url).searchParams.get('month');
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fail('Choose a month.');
  if (!month) month = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  const start = month + '-01';
  const admin = seesAll(user);
  const ids = visibleIds(user);
  const { stages } = dealSetupOf(user);
  const chances = JSON.stringify(Object.fromEntries(stages.map(s => [s.name, s.chance])));

  const { rows: people } = await query(
    `SELECT u.id, u.name, COALESCE(t.amount, 0)::float8 AS target,
            COALESCE(w.won, 0)::float8 AS won, COALESCE(w.won_count, 0)::int AS "wonCount",
            COALESCE(o.open_value, 0)::float8 AS "openValue", COALESCE(o.weighted, 0)::float8 AS weighted, COALESCE(o.open_count, 0)::int AS "openCount"
       FROM users u
       LEFT JOIN targets t ON t.user_id = u.id AND t.month = $2::date
       LEFT JOIN LATERAL (
         SELECT sum(value) AS won, count(*) AS won_count FROM deals d
          WHERE d.company_id = $1 AND d.owner_id = u.id AND d.status = 'won'
            AND (d.closed_at AT TIME ZONE $3) >= $2::date AND (d.closed_at AT TIME ZONE $3) < ($2::date + interval '1 month')) w ON true
       LEFT JOIN LATERAL (
         SELECT sum(value) AS open_value, count(*) AS open_count,
                sum(value * COALESCE(($4::jsonb ->> d.stage)::numeric, 0) / 100) AS weighted FROM deals d
          WHERE d.company_id = $1 AND d.owner_id = u.id AND d.status = 'open'
            AND d.expected_close >= $2::date AND d.expected_close < ($2::date + interval '1 month')) o ON true
      WHERE u.company_id = $1 AND u.active AND ($5 OR u.id = ANY($6::uuid[]))
      ORDER BY u.created_at`,
    [user.companyId, start, zone, chances, admin, ids]);

  const scope = `d.company_id = $1 AND ($2 OR d.owner_id = ANY($3::uuid[]))`;
  const { rows: lost } = await query(
    `SELECT d.lost_reason AS reason, count(*)::int AS count, sum(d.value)::float8 AS value FROM deals d
      WHERE ${scope} AND d.status = 'lost'
        AND (d.closed_at AT TIME ZONE $5) >= $4::date AND (d.closed_at AT TIME ZONE $5) < ($4::date + interval '1 month')
      GROUP BY d.lost_reason ORDER BY count(*) DESC, sum(d.value) DESC`,
    [user.companyId, admin, ids, start, zone]);
  const { rows: [noDate] } = await query(
    `SELECT count(*)::int AS count, COALESCE(sum(d.value), 0)::float8 AS value FROM deals d WHERE ${scope} AND d.status = 'open' AND d.expected_close IS NULL`,
    [user.companyId, admin, ids]);
  const { rows: [overdue] } = await query(
    `SELECT count(*)::int AS count, COALESCE(sum(d.value), 0)::float8 AS value FROM deals d
      WHERE ${scope} AND d.status = 'open' AND d.expected_close < (now() AT TIME ZONE $4)::date`,
    [user.companyId, admin, ids, zone]);
  // Deals not owned by anyone still count in the totals.
  let unowned = null;
  if (admin) {
    const { rows: [u] } = await query(
      `SELECT COALESCE(sum(value) FILTER (WHERE status = 'won' AND (closed_at AT TIME ZONE $3) >= $2::date AND (closed_at AT TIME ZONE $3) < ($2::date + interval '1 month')), 0)::float8 AS won,
              COALESCE(sum(value * COALESCE(($4::jsonb ->> stage)::numeric, 0) / 100) FILTER (WHERE status = 'open' AND expected_close >= $2::date AND expected_close < ($2::date + interval '1 month')), 0)::float8 AS weighted
         FROM deals WHERE company_id = $1 AND owner_id IS NULL`, [user.companyId, start, zone, chances]);
    if (u.won || u.weighted) unowned = u;
  }
  const sum = k => people.reduce((a, p) => a + p[k], 0) + (unowned?.[k] ?? 0);
  return json({
    month, people, unowned, lost, noDate, overdue,
    totals: { target: sum('target'), won: sum('won'), weighted: sum('weighted'), openValue: people.reduce((a, p) => a + p.openValue, 0) },
  });
}, { anyPlan: true });
