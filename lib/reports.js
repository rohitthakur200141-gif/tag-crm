import 'server-only';
import { query } from './db';
import { isAdmin, leadsOthers, seesAll, visibleIds } from './auth';
import { namesOfType, setupOf } from './industries';
import { isId } from './sales';
import { readRange, zoneOf } from './analytics';

// Kinds of money spent. Shared wording for the expenses form and the report.
export { EXPENSE_CATEGORIES } from './expense-categories';

export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const thisMonth = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
const shift = (key, n) => { const [y, m] = key.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

// Who a report is about. Owners and admins: the whole company or any one person. Managers: their teams
// (themselves included) or one person in them. Everyone else: only themselves, whatever they ask for.
// person: the ids the queries filter by (null = everyone). personId: set when it is one person. everyone: a group view.
export async function reportScope(user, personParam) {
  const mine = { person: [user.id], personId: user.id, personName: user.name, everyone: false };
  if (!leadsOthers(user)) return mine;
  if (!personParam || personParam === 'all') return { person: seesAll(user) ? null : visibleIds(user), personId: null, personName: null, everyone: true };
  if (!isId(personParam)) return null;
  if (!seesAll(user) && !visibleIds(user).includes(personParam)) return null;
  const { rows: [p] } = await query('SELECT id, name FROM users WHERE id = $1 AND company_id = $2', [personParam, user.companyId]);
  return p ? { person: [p.id], personId: p.id, personName: p.name, everyone: false } : null;
}

// Sales, leads, profit and loss for one month, plus the 12 months up to it for the growth charts.
// Money is counted when a deal is won (by its owner) and when an expense is spent.
export async function buildReport(user, { month, person }) {
  const zone = user.timeZone || 'Asia/Kolkata';
  const start = month + '-01';
  const from = shift(month, -11) + '-01';
  const { stages } = setupOf(user);
  const won = namesOfType(stages, 'won');
  const closed = namesOfType(stages, 'won', 'lost', 'invalid');
  const noAnswer = namesOfType(stages, 'noanswer', 'invalid');
  const c = user.companyId;

  const months = `SELECT generate_series($2::date, $3::date, interval '1 month')::date AS month`;
  // True when a timestamp falls in the given month, counted in the company's time zone.
  const inMonth = (col, monthRef, zoneRef) => `date_trunc('month', ${col} AT TIME ZONE ${zoneRef})::date = ${monthRef}`;

  const [deals, spend, leads, calls, people, collected, target, expenses, topDeals] = await Promise.all([
    query(
      `WITH m AS (${months})
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              COALESCE(sum(d.value) FILTER (WHERE d.status = 'won'), 0)::float8 AS revenue,
              COALESCE(sum(d.cost) FILTER (WHERE d.status = 'won'), 0)::float8 AS "dealCost",
              count(d.id) FILTER (WHERE d.status = 'won')::int AS won,
              count(d.id) FILTER (WHERE d.status = 'lost')::int AS lost
         FROM m LEFT JOIN deals d ON d.company_id = $1 AND d.status IN ('won', 'lost')
              AND ($4::uuid[] IS NULL OR d.owner_id = ANY($4::uuid[])) AND ${inMonth('d.closed_at', 'm.month', '$5')}
        GROUP BY m.month ORDER BY m.month`,
      [c, from, start, person, zone]),
    query(
      `WITH m AS (${months})
       SELECT to_char(m.month, 'YYYY-MM') AS month, COALESCE(sum(e.amount), 0)::float8 AS expenses
         FROM m LEFT JOIN expenses e ON e.company_id = $1 AND ($4::uuid[] IS NULL OR e.user_id = ANY($4::uuid[]))
              AND date_trunc('month', e.spent_on)::date = m.month
        GROUP BY m.month ORDER BY m.month`,
      [c, from, start, person]),
    query(
      `WITH m AS (${months})
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND ($4::uuid[] IS NULL OR l.assigned_to = ANY($4::uuid[])) AND ${inMonth('l.created_at', 'm.month', '$5')}) AS "newLeads",
              (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND ($4::uuid[] IS NULL OR l.assigned_to = ANY($4::uuid[]))
                  AND l.status = ANY($6::text[]) AND ${inMonth('l.stage_changed_at', 'm.month', '$5')}) AS converted,
              (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND ($4::uuid[] IS NULL OR l.assigned_to = ANY($4::uuid[]))
                  AND l.status = ANY($7::text[]) AND ${inMonth('l.stage_changed_at', 'm.month', '$5')}) AS closed
         FROM m ORDER BY m.month`,
      [c, from, start, person, zone, won, closed]),
    query(
      `SELECT count(*)::int AS calls, count(*) FILTER (WHERE NOT (status = ANY($5::text[])))::int AS connected,
              COALESCE(sum(duration_sec), 0)::int AS "talkSeconds"
         FROM call_logs WHERE company_id = $1 AND ($2::uuid[] IS NULL OR user_id = ANY($2::uuid[])) AND ${inMonth('created_at', '$3::date', '$4')}`,
      [c, person, start, zone, noAnswer]),
    // Everyone's numbers for the month, for the per-person table (company view only).
    person?.length === 1 ? { rows: [] } : query(
      `SELECT u.id, u.name, u.role,
              COALESCE(d.revenue, 0)::float8 AS revenue, COALESCE(d.cost, 0)::float8 AS "dealCost", COALESCE(d.won, 0)::int AS won,
              COALESCE(e.amount, 0)::float8 AS expenses, COALESCE(t.amount, 0)::float8 AS target,
              (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND l.assigned_to = u.id AND l.status = ANY($4::text[]) AND ${inMonth('l.stage_changed_at', '$2::date', '$3')}) AS converted,
              (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND l.assigned_to = u.id AND ${inMonth('l.created_at', '$2::date', '$3')}) AS "newLeads",
              (SELECT count(*)::int FROM call_logs cl WHERE cl.company_id = $1 AND cl.user_id = u.id AND ${inMonth('cl.created_at', '$2::date', '$3')}) AS calls
         FROM users u
         LEFT JOIN LATERAL (SELECT sum(value) AS revenue, sum(cost) AS cost, count(*) AS won FROM deals
                             WHERE company_id = $1 AND owner_id = u.id AND status = 'won' AND ${inMonth('closed_at', '$2::date', '$3')}) d ON true
         LEFT JOIN LATERAL (SELECT sum(amount) AS amount FROM expenses
                             WHERE company_id = $1 AND user_id = u.id AND date_trunc('month', spent_on)::date = $2::date) e ON true
         LEFT JOIN targets t ON t.user_id = u.id AND t.month = $2::date
        WHERE u.company_id = $1 AND ($5::uuid[] IS NULL OR u.id = ANY($5::uuid[])) ORDER BY u.created_at`,
      [c, start, zone, won, person]),
    query(`SELECT COALESCE(sum(p.amount), 0)::float8 AS amount FROM payments_in p JOIN deals d ON d.id = p.deal_id
            WHERE p.company_id = $1 AND date_trunc('month', p.paid_on)::date = $2::date AND ($3::uuid[] IS NULL OR d.owner_id = ANY($3::uuid[]))`, [c, start, person]),
    query(`SELECT COALESCE(sum(amount), 0)::float8 AS amount FROM targets WHERE company_id = $1 AND month = $2::date AND ($3::uuid[] IS NULL OR user_id = ANY($3::uuid[]))`,
      [c, start, person]),
    query(
      `SELECT e.id, e.category, e.amount::float8 AS amount, to_char(e.spent_on, 'YYYY-MM-DD') AS "spentOn", e.note,
              e.user_id AS "userId", u.name AS "userName", e.created_by AS "createdBy"
         FROM expenses e LEFT JOIN users u ON u.id = e.user_id
        WHERE e.company_id = $1 AND ($2::uuid[] IS NULL OR e.user_id = ANY($2::uuid[])) AND date_trunc('month', e.spent_on)::date = $3::date
        ORDER BY e.spent_on DESC, e.created_at DESC LIMIT 500`,
      [c, person, start]),
    query(
      `SELECT d.id, d.title, d.value::float8 AS value, d.cost::float8 AS cost, d.closed_at AS "closedAt", o.name AS "ownerName", l.name AS "leadName"
         FROM deals d LEFT JOIN users o ON o.id = d.owner_id LEFT JOIN leads l ON l.id = d.lead_id
        WHERE d.company_id = $1 AND d.status = 'won' AND ($2::uuid[] IS NULL OR d.owner_id = ANY($2::uuid[])) AND ${inMonth('d.closed_at', '$3::date', '$4')}
        ORDER BY d.value DESC LIMIT 10`,
      [c, person, start, zone]),
  ]);

  const series = deals.rows.map((d, i) => {
    const e = spend.rows[i].expenses, l = leads.rows[i];
    return { ...d, expenses: e, profit: d.revenue - d.dealCost - e, newLeads: l.newLeads, converted: l.converted, closedLeads: l.closed };
  });
  const now = series.at(-1), before = series.at(-2);
  // Change against last month, in %. Left out when last month was zero or a loss, where a % means nothing.
  const growth = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

  return {
    month, zone,
    summary: {
      revenue: now.revenue, dealCost: now.dealCost, expenses: now.expenses, profit: now.profit,
      won: now.won, lost: now.lost, winRate: now.won + now.lost ? Math.round((now.won / (now.won + now.lost)) * 100) : null,
      averageDeal: now.won ? now.revenue / now.won : 0,
      newLeads: now.newLeads, converted: now.converted,
      conversionRate: now.closedLeads ? Math.round((now.converted / now.closedLeads) * 100) : null,
      target: target.rows[0].amount, collected: collected.rows[0].amount,
      calls: calls.rows[0].calls, connected: calls.rows[0].connected, talkSeconds: calls.rows[0].talkSeconds,
      growth: { revenue: growth(now.revenue, before.revenue), profit: growth(now.profit, before.profit), converted: growth(now.converted, before.converted), won: growth(now.won, before.won) },
    },
    series,
    people: people.rows.map(p => ({ ...p, profit: p.revenue - p.dealCost - p.expenses })),
    expenses: expenses.rows,
    topDeals: topDeals.rows,
  };
}

// Reads ?from=&to=&person= for the range reports. Returns { range, scope } or { error, status }.
export async function rangeAndScope(request, user) {
  const sp = new URL(request.url).searchParams;
  const range = readRange(sp, zoneOf(user));
  if (range.error) return { error: range.error, status: 400 };
  const asked = sp.get('person');
  const scope = await reportScope(user, asked);
  if (!scope) return { error: 'That team member was not found.', status: 404 };
  if (asked && asked !== 'all' && asked !== scope.personId) return { error: 'You can only see your own report.', status: 403 };
  return { range, scope };
}
