import 'server-only';
import { query } from './db';
import { namesOfType, setupOf } from './industries';
import { callsReport, leadsReport, pipelineReport, today, zoneOf } from './analytics';
import { buildReport } from './reports';

// The Analytics page: the whole business at a glance. Built on the same reports as the Reports page, so the numbers
// agree, plus totals against the period before, activity over time, the best times to call, and money in and due.
// Who may see what is decided by rangeAndScope in lib/reports.js (person = ids to show, null = everyone).

const DAY = 864e5;
const plus = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
const local = (col, zone) => `(${col} AT TIME ZONE ${zone})::date`;

async function totals(user, { from, to, person }) {
  const { stages } = setupOf(user);
  const { rows: [t] } = await query(
    `SELECT (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${local('l.created_at', '$4')} BETWEEN $2::date AND $3::date) AS leads,
            c.calls, c.connected, d.won, d.lost, d.sales, d.cost,
            (SELECT COALESCE(sum(e.amount), 0)::float8 FROM expenses e WHERE e.company_id = $1 AND ($5::uuid[] IS NULL OR e.user_id = ANY($5::uuid[])) AND e.spent_on BETWEEN $2::date AND $3::date) AS expenses,
            (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p JOIN deals x ON x.id = p.deal_id
              WHERE p.company_id = $1 AND ($5::uuid[] IS NULL OR x.owner_id = ANY($5::uuid[])) AND p.paid_on BETWEEN $2::date AND $3::date) AS collected
       FROM (SELECT count(*)::int AS calls, count(*) FILTER (WHERE NOT (status = ANY($6::text[])))::int AS connected FROM call_logs
              WHERE company_id = $1 AND ($5::uuid[] IS NULL OR user_id = ANY($5::uuid[])) AND ${local('created_at', '$4')} BETWEEN $2::date AND $3::date) c,
            (SELECT count(*) FILTER (WHERE status = 'won')::int AS won, count(*) FILTER (WHERE status = 'lost')::int AS lost,
                    COALESCE(sum(value) FILTER (WHERE status = 'won'), 0)::float8 AS sales, COALESCE(sum(cost) FILTER (WHERE status = 'won'), 0)::float8 AS cost FROM deals
              WHERE company_id = $1 AND status IN ('won', 'lost') AND ($5::uuid[] IS NULL OR owner_id = ANY($5::uuid[])) AND ${local('closed_at', '$4')} BETWEEN $2::date AND $3::date) d`,
    [user.companyId, from, to, zoneOf(user), person, namesOfType(stages, 'noanswer', 'invalid')]);
  return { ...t, profit: t.sales - t.cost - t.expenses, connectRate: t.calls ? Math.round((t.connected / t.calls) * 100) : null, winRate: t.won + t.lost ? Math.round((t.won / (t.won + t.lost)) * 100) : null };
}

export async function businessAnalytics(user, { from, to, person }) {
  const zone = zoneOf(user), c = user.companyId;
  const noAnswer = namesOfType(setupOf(user).stages, 'noanswer', 'invalid');
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  const before = { from: plus(from, -days), to: plus(from, -1), person };
  // Long ranges are shown by week or month, so the lines stay readable.
  const step = days <= 45 ? 'day' : days <= 190 ? 'week' : 'month';
  const now = today(zone);
  const [current, previous, trend, heat, cash, overdue, calls, leads, deals, sales] = await Promise.all([
    totals(user, { from, to, person }),
    totals(user, before),
    query(
      `WITH b AS (SELECT generate_series(date_trunc($6::text, $2::date::timestamp), $3::date::timestamp, ('1 ' || $6)::interval)::date AS day),
            l AS (SELECT date_trunc($6::text, l.created_at AT TIME ZONE $4)::date AS day, count(*)::int AS n FROM leads l
                   WHERE l.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${local('l.created_at', '$4')} BETWEEN $2::date AND $3::date GROUP BY 1),
            k AS (SELECT date_trunc($6::text, created_at AT TIME ZONE $4)::date AS day, count(*)::int AS n, count(*) FILTER (WHERE NOT (status = ANY($7::text[])))::int AS ok FROM call_logs
                   WHERE company_id = $1 AND ($5::uuid[] IS NULL OR user_id = ANY($5::uuid[])) AND ${local('created_at', '$4')} BETWEEN $2::date AND $3::date GROUP BY 1)
       SELECT to_char(b.day, 'YYYY-MM-DD') AS day, COALESCE(l.n, 0) AS leads, COALESCE(k.n, 0) AS calls, COALESCE(k.ok, 0) AS connected
         FROM b LEFT JOIN l ON l.day = b.day LEFT JOIN k ON k.day = b.day ORDER BY b.day`, [c, from, to, zone, person, step, noAnswer]),
    // Weekday (1 = Monday) by hour, in the company's time zone.
    query(
      `SELECT extract(isodow FROM created_at AT TIME ZONE $4)::int AS day, extract(hour FROM created_at AT TIME ZONE $4)::int AS hour, count(*)::int AS calls,
              count(*) FILTER (WHERE NOT (status = ANY($6::text[])))::int AS connected
         FROM call_logs WHERE company_id = $1 AND ($5::uuid[] IS NULL OR user_id = ANY($5::uuid[])) AND ${local('created_at', '$4')} BETWEEN $2::date AND $3::date
        GROUP BY 1, 2`, [c, from, to, zone, person, noAnswer]),
    // Money received, and what is still owed, by the month it's due: five months back to three ahead.
    query(
      `WITH m AS (SELECT generate_series(date_trunc('month', $2::date::timestamp) - interval '5 months', date_trunc('month', $2::date::timestamp) + interval '3 months', interval '1 month')::date AS month)
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p JOIN deals d ON d.id = p.deal_id
                WHERE p.company_id = $1 AND ($3::uuid[] IS NULL OR d.owner_id = ANY($3::uuid[])) AND date_trunc('month', p.paid_on::timestamp)::date = m.month) AS collected,
              (SELECT COALESCE(sum(GREATEST(0, i.amount - (SELECT COALESCE(sum(p.amount), 0) FROM payments_in p WHERE p.instalment_id = i.id))), 0)::float8
                 FROM instalments i JOIN deals d ON d.id = i.deal_id
                WHERE i.company_id = $1 AND ($3::uuid[] IS NULL OR d.owner_id = ANY($3::uuid[])) AND date_trunc('month', i.due_date::timestamp)::date = m.month) AS due
         FROM m ORDER BY m.month`, [c, now, person]),
    query(
      `SELECT COALESCE(sum(x.owed), 0)::float8 AS amount, count(*) FILTER (WHERE x.owed > 0)::int AS count
         FROM (SELECT GREATEST(0, i.amount - (SELECT COALESCE(sum(p.amount), 0) FROM payments_in p WHERE p.instalment_id = i.id)) AS owed
                 FROM instalments i JOIN deals d ON d.id = i.deal_id
                WHERE i.company_id = $1 AND ($3::uuid[] IS NULL OR d.owner_id = ANY($3::uuid[])) AND i.due_date < $2::date) x`, [c, now, person]),
    callsReport(user, { from, to, person }),
    leadsReport(user, { from, to, person }),
    pipelineReport(user, { from, to, person }),
    buildReport(user, { month: to.slice(0, 7), person }),
  ]);
  const people = calls.people.map(p => {
    const d = deals.people.find(x => x.id === p.id) ?? {};
    return { id: p.id, name: p.name, calls: p.calls, connectRate: p.connectRate, won: d.won ?? 0, sales: d.wonValue ?? 0, winRate: d.winRate ?? null };
  });
  const data = {
    step, before: { from: before.from, to: before.to }, totals: current, previous,
    trend: trend.rows, heat: heat.rows, cash: cash.rows, overdue: overdue.rows[0],
    funnel: leads.funnel, sources: leads.sources, ages: leads.ages, untouched: leads.summary.untouched,
    pipeline: { stages: deals.byStage, openDeals: deals.summary.openDeals, openValue: deals.summary.openValue, weighted: deals.summary.weighted, cycleDays: deals.summary.cycleDays },
    months: sales.series.map((m, i) => ({ month: m.month, sales: m.revenue, costs: m.dealCost + m.expenses, profit: m.profit, won: deals.months[i]?.won ?? m.won, lost: deals.months[i]?.lost ?? m.lost })),
    reasons: deals.reasons, people,
    target: { month: to.slice(0, 7), amount: sales.summary.target, reached: sales.summary.revenue },
  };
  return { ...data, findings: findings(data) };
}

// Plain statements worth acting on, each from enough data to mean something. { tone: 'good' | 'bad' | 'info', … }
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hourText = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
function findings(d) {
  const out = [];
  const rupee = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const slots = d.heat.filter(h => h.calls >= 8).map(h => ({ ...h, rate: Math.round((h.connected / h.calls) * 100) })).sort((a, b) => b.rate - a.rate || b.calls - a.calls);
  if (slots.length >= 3 && slots[0].rate >= (d.totals.connectRate ?? 0) + 10) {
    const b = slots[0];
    out.push({ tone: 'good', icon: 'clock', title: `Best time to call: ${WEEK[b.day - 1]}, ${hourText(b.hour)} to ${hourText((b.hour + 1) % 24)}`, text: `${b.connected} of ${b.calls} calls connected then (${b.rate}%), against ${d.totals.connectRate}% overall.` });
  }
  if (d.overdue.count) out.push({ tone: 'bad', icon: 'card', title: `${rupee(d.overdue.amount)} is overdue`, text: `${d.overdue.count} instalment${d.overdue.count === 1 ? ' is' : 's are'} past the due date.`, href: '/deals?view=collections' });
  if (d.untouched) out.push({ tone: 'bad', icon: 'phone', title: `${d.untouched} open lead${d.untouched === 1 ? ' has' : 's have'} never been called`, text: 'Call the newest ones first: they’re the most likely to answer.', href: '/reports?tab=leads' });
  const good = d.sources.filter(s => s.leads >= 10 && s.converted).sort((a, b) => b.conversionRate - a.conversionRate)[0];
  if (good && d.sources.length > 1) out.push({ tone: 'good', icon: 'bolt', title: `${good.source} converts best`, text: `${good.converted} of ${good.leads} leads won (${good.conversionRate}%).` });
  const waste = d.sources.filter(s => s.leads >= 20 && !s.converted).sort((a, b) => b.leads - a.leads)[0];
  if (waste) out.push({ tone: 'bad', icon: 'bolt', title: `${waste.source} hasn’t won anything yet`, text: `${waste.leads} leads in this period, none won so far.` });
  const why = d.reasons.filter(r => r.reason !== 'No reason')[0];
  if (why && why.deals >= 3) out.push({ tone: 'info', icon: 'info', title: `Most deals are lost to “${why.reason}”`, text: `${why.deals} deals worth ${rupee(why.value)}.` });
  if (d.totals.won + d.totals.lost >= 5 && d.previous.won + d.previous.lost >= 5 && Math.abs(d.totals.winRate - d.previous.winRate) >= 8) {
    const up = d.totals.winRate > d.previous.winRate;
    out.push({ tone: up ? 'good' : 'bad', icon: 'chart', title: `Win rate is ${up ? 'up' : 'down'} to ${d.totals.winRate}%`, text: `It was ${d.previous.winRate}% in the period before.` });
  }
  return out.slice(0, 6);
}
