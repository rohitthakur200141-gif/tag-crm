import 'server-only';
import { query } from './db';
import { CLOSED_TYPES, namesOfType, setupOf } from './industries';
import { dealSetupOf } from './deals';

// Reports over a date range (both days included, in the company's time zone), for the whole company or one person.
// Who may see what is decided by reportScope in lib/reports.js.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const zoneOf = user => user.timeZone || 'Asia/Kolkata';
export const today = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ?from=&to= → { from, to } or { error }. Default: the last 30 days. At most a year and a bit.
export function readRange(sp, zone) {
  const to = sp.get('to') || today(zone);
  const from = sp.get('from') || addDays(to, -29);
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return { error: 'Choose a valid date range.' };
  if (from > to) return { error: 'The start date is after the end date.' };
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 400) return { error: 'Choose a range of up to a year.' };
  return { from, to };
}

// SQL: a timestamp column falls between $from and $to (local dates).
const between = (col, zone, from, to) => `(${col} AT TIME ZONE ${zone})::date BETWEEN ${from}::date AND ${to}::date`;
const typesOf = user => {
  const { stages } = setupOf(user);
  return { stages, won: namesOfType(stages, 'won'), closed: namesOfType(stages, ...CLOSED_TYPES), noAnswer: namesOfType(stages, 'noanswer', 'invalid') };
};

// ---------- calls ----------
export async function callsReport(user, { from, to, person }) {
  const zone = zoneOf(user), c = user.companyId;
  const { noAnswer } = typesOf(user);
  const inRange = between('cl.created_at', '$4', '$2', '$3');
  const [days, people, hours] = await Promise.all([
    query(
      `WITH d AS (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(cl.id)::int AS calls,
              count(cl.id) FILTER (WHERE NOT (cl.status = ANY($6::text[])))::int AS connected
         FROM d LEFT JOIN call_logs cl ON cl.company_id = $1 AND ($5::uuid[] IS NULL OR cl.user_id = ANY($5::uuid[])) AND (cl.created_at AT TIME ZONE $4)::date = d.day
        GROUP BY d.day ORDER BY d.day`, [c, from, to, zone, person, noAnswer]),
    query(
      `SELECT u.id, u.name, count(cl.id)::int AS calls,
              count(cl.id) FILTER (WHERE NOT (cl.status = ANY($6::text[])))::int AS connected,
              COALESCE(sum(cl.duration_sec), 0)::int AS "talkSeconds",
              count(cl.duration_sec)::int AS timed,
              count(DISTINCT (cl.created_at AT TIME ZONE $4)::date)::int AS "activeDays",
              count(DISTINCT cl.lead_id)::int AS leads
         FROM users u LEFT JOIN call_logs cl ON cl.user_id = u.id AND cl.company_id = $1 AND ${inRange}
        WHERE u.company_id = $1 AND ($5::uuid[] IS NULL OR u.id = ANY($5::uuid[]))
        GROUP BY u.id, u.name, u.created_at ORDER BY count(cl.id) DESC, u.created_at`, [c, from, to, zone, person, noAnswer]),
    query(
      `SELECT extract(hour FROM cl.created_at AT TIME ZONE $4)::int AS hour, count(*)::int AS calls,
              count(*) FILTER (WHERE NOT (cl.status = ANY($6::text[])))::int AS connected
         FROM call_logs cl WHERE cl.company_id = $1 AND ($5::uuid[] IS NULL OR cl.user_id = ANY($5::uuid[])) AND ${inRange}
        GROUP BY 1 ORDER BY 1`, [c, from, to, zone, person, noAnswer]),
  ]);
  const total = people.rows.reduce((a, p) => ({ calls: a.calls + p.calls, connected: a.connected + p.connected, talk: a.talk + p.talkSeconds, timed: a.timed + p.timed }), { calls: 0, connected: 0, talk: 0, timed: 0 });
  const busy = days.rows.filter(d => d.calls).length;
  return {
    summary: { calls: total.calls, connected: total.connected, connectRate: total.calls ? Math.round((total.connected / total.calls) * 100) : null,
      talkSeconds: total.talk, averageSeconds: total.timed ? Math.round(total.talk / total.timed) : null, perDay: busy ? Math.round(total.calls / busy) : 0 },
    days: days.rows,
    people: people.rows.map(p => ({ ...p, connectRate: p.calls ? Math.round((p.connected / p.calls) * 100) : null, averageSeconds: p.timed ? Math.round(p.talkSeconds / p.timed) : null,
      perDay: p.activeDays ? Math.round(p.calls / p.activeDays) : 0 })),
    hours: Array.from({ length: 24 }, (_, h) => hours.rows.find(r => r.hour === h) ?? { hour: h, calls: 0, connected: 0 }),
  };
}


const FORWARD = ['new', 'positive', 'meeting', 'won'];
function funnelOf(stages, leads, total) {
  const forward = stages.filter(s => FORWARD.includes(s.type));
  const rank = Object.fromEntries(forward.map((s, i) => [s.name, i]));
  const atLeast = forward.map(() => 0);
  for (const l of leads) {
    const furthest = Math.max(0, ...l.stages.filter(x => x in rank).map(x => rank[x]));
    for (let i = 0; i <= furthest; i++) atLeast[i]++;
  }
  const funnel = forward.map((s, i) => ({ name: s.name, type: s.type, color: s.color, reached: atLeast[i],
    ofAll: total ? Math.round((atLeast[i] / total) * 100) : 0, fromPrevious: i && atLeast[i - 1] ? Math.round((atLeast[i] / atLeast[i - 1]) * 100) : null }));
  const outcomes = stages.filter(s => !FORWARD.includes(s.type)).map(s => ({ name: s.name, type: s.type, color: s.color,
    reached: leads.filter(l => l.stages.includes(s.name)).length }));
  return { funnel, outcomes };
}

// ---------- leads, stages and sources ----------
export async function leadsReport(user, { from, to, person }) {
  const zone = zoneOf(user), c = user.companyId;
  const { stages, won, closed } = typesOf(user);
  const created = between('l.created_at', '$4', '$2', '$3');
  const args = [c, from, to, zone, person];
  const [funnel, byStage, sources, moves, ages, untouched, untouchedList] = await Promise.all([
    // Every stage each lead that came in during the range has been in (now, in a call outcome, or in the stage history).
    query(
      `SELECT l.id, array_remove(array_agg(DISTINCT s.stage), NULL) AS stages
         FROM leads l
         LEFT JOIN LATERAL (SELECT l.status AS stage UNION SELECT x.status FROM call_logs x WHERE x.lead_id = l.id
                            UNION SELECT x.to_stage FROM stage_changes x WHERE x.lead_id = l.id) s ON true
        WHERE l.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${created}
        GROUP BY l.id LIMIT 50000`, args),
    query(
      `SELECT l.status AS stage, count(*)::int AS leads FROM leads l
        WHERE l.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${created} GROUP BY l.status`, args),
    // Per source: leads in the range, how many were called, how many are won, and the deals won from them (any time).
    query(
      `SELECT COALESCE(NULLIF(l.source, ''), 'Not set') AS source, count(*)::int AS leads,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM call_logs x WHERE x.lead_id = l.id))::int AS contacted,
              count(*) FILTER (WHERE l.status = ANY($6::text[]))::int AS converted,
              COALESCE(sum(d.won), 0)::int AS "dealsWon", COALESCE(sum(d.value), 0)::float8 AS revenue
         FROM leads l
         LEFT JOIN LATERAL (SELECT count(*) AS won, sum(value) AS value FROM deals WHERE lead_id = l.id AND status = 'won') d ON true
        WHERE l.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${created}
        GROUP BY 1 ORDER BY count(*) DESC LIMIT 50`, [...args, won]),
    // Moves between stages during the range.
    query(
      `SELECT sc.from_stage AS "from", sc.to_stage AS "to", count(*)::int AS leads
         FROM stage_changes sc JOIN leads l ON l.id = sc.lead_id
        WHERE sc.company_id = $1 AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[])) AND ${between('sc.created_at', '$4', '$2', '$3')} AND sc.from_stage IS NOT NULL
        GROUP BY 1, 2 ORDER BY count(*) DESC LIMIT 30`, args),
    // Open leads by age (today, not the range).
    query(
      `SELECT count(*) FILTER (WHERE now() - l.created_at < interval '1 day')::int AS d0,
              count(*) FILTER (WHERE now() - l.created_at >= interval '1 day' AND now() - l.created_at < interval '4 days')::int AS d1,
              count(*) FILTER (WHERE now() - l.created_at >= interval '4 days' AND now() - l.created_at < interval '8 days')::int AS d4,
              count(*) FILTER (WHERE now() - l.created_at >= interval '8 days' AND now() - l.created_at < interval '31 days')::int AS d8,
              count(*) FILTER (WHERE now() - l.created_at >= interval '31 days')::int AS d31,
              COALESCE(round(avg(extract(epoch FROM now() - l.created_at) / 86400)), 0)::int AS "averageDays"
         FROM leads l WHERE l.company_id = $1 AND ($2::uuid[] IS NULL OR l.assigned_to = ANY($2::uuid[])) AND NOT (l.status = ANY($3::text[]))`, [c, person, closed]),
    query(
      `SELECT count(*)::int AS count FROM leads l
        WHERE l.company_id = $1 AND ($2::uuid[] IS NULL OR l.assigned_to = ANY($2::uuid[])) AND NOT (l.status = ANY($3::text[]))
          AND NOT EXISTS (SELECT 1 FROM call_logs x WHERE x.lead_id = l.id)`, [c, person, closed]),
    query(
      `SELECT l.id, l.name, l.phone, l.source, l.created_at AS "createdAt", u.name AS "assignedName" FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
        WHERE l.company_id = $1 AND ($2::uuid[] IS NULL OR l.assigned_to = ANY($2::uuid[])) AND NOT (l.status = ANY($3::text[]))
          AND NOT EXISTS (SELECT 1 FROM call_logs x WHERE x.lead_id = l.id)
        ORDER BY l.created_at LIMIT 15`, [c, person, closed]),
  ]);
  const total = byStage.rows.reduce((a, r) => a + r.leads, 0);
  return {
    summary: { leads: total, converted: byStage.rows.filter(r => won.includes(r.stage)).reduce((a, r) => a + r.leads, 0), untouched: untouched.rows[0].count, averageAgeDays: ages.rows[0].averageDays },
    // Funnel over the forward stages (new → interested → meeting → won), counting leads that got at least that far,
    // so each step is a share of the one before. Other outcomes (no answer, lost…) are counted on their own.
    ...funnelOf(stages, funnel.rows, total),
    stages: stages.map(s => ({ name: s.name, color: s.color, type: s.type, leads: byStage.rows.find(r => r.stage === s.name)?.leads ?? 0 })),
    sources: sources.rows.map(s => ({ ...s, contactRate: s.leads ? Math.round((s.contacted / s.leads) * 100) : 0, conversionRate: s.leads ? Math.round((s.converted / s.leads) * 100) : 0 })),
    moves: moves.rows,
    ages: [['Under a day', ages.rows[0].d0], ['1–3 days', ages.rows[0].d1], ['4–7 days', ages.rows[0].d4], ['8–30 days', ages.rows[0].d8], ['Over 30 days', ages.rows[0].d31]].map(([label, leads]) => ({ label, leads })),
    untouched: untouchedList.rows,
  };
}

// ---------- deals ----------
export async function pipelineReport(user, { from, to, person }) {
  const zone = zoneOf(user), c = user.companyId;
  const { stages } = dealSetupOf(user);
  const chances = JSON.stringify(Object.fromEntries(stages.map(s => [s.name, s.chance])));
  const closedIn = between('d.closed_at', '$4', '$2', '$3');
  const monthFrom = to.slice(0, 7) + '-01';
  const [open, months, people, reasons, totals] = await Promise.all([
    query(
      `SELECT d.stage, count(*)::int AS deals, COALESCE(sum(d.value), 0)::float8 AS value,
              COALESCE(sum(d.value * COALESCE(($3::jsonb ->> d.stage)::numeric, 0) / 100), 0)::float8 AS weighted
         FROM deals d WHERE d.company_id = $1 AND d.status = 'open' AND ($2::uuid[] IS NULL OR d.owner_id = ANY($2::uuid[])) GROUP BY d.stage`, [c, person, chances]),
    query(
      `WITH m AS (SELECT generate_series($2::date - interval '11 months', $2::date, interval '1 month')::date AS month)
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              count(d.id) FILTER (WHERE d.status = 'won')::int AS won, count(d.id) FILTER (WHERE d.status = 'lost')::int AS lost,
              COALESCE(sum(d.value) FILTER (WHERE d.status = 'won'), 0)::float8 AS "wonValue", COALESCE(sum(d.value) FILTER (WHERE d.status = 'lost'), 0)::float8 AS "lostValue"
         FROM m LEFT JOIN deals d ON d.company_id = $1 AND d.status IN ('won', 'lost') AND ($3::uuid[] IS NULL OR d.owner_id = ANY($3::uuid[]))
              AND date_trunc('month', d.closed_at AT TIME ZONE $4)::date = m.month
        GROUP BY m.month ORDER BY m.month`, [c, monthFrom, person, zone]),
    query(
      `SELECT u.id, u.name,
              count(d.id) FILTER (WHERE d.status = 'won' AND ${closedIn})::int AS won,
              count(d.id) FILTER (WHERE d.status = 'lost' AND ${closedIn})::int AS lost,
              COALESCE(sum(d.value) FILTER (WHERE d.status = 'won' AND ${closedIn}), 0)::float8 AS "wonValue",
              round(avg(extract(epoch FROM d.closed_at - d.created_at) / 86400) FILTER (WHERE d.status = 'won' AND ${closedIn}))::int AS "cycleDays",
              count(d.id) FILTER (WHERE d.status = 'open')::int AS "openDeals",
              COALESCE(sum(d.value) FILTER (WHERE d.status = 'open'), 0)::float8 AS "openValue"
         FROM users u LEFT JOIN deals d ON d.owner_id = u.id AND d.company_id = $1
        WHERE u.company_id = $1 AND ($5::uuid[] IS NULL OR u.id = ANY($5::uuid[]))
        GROUP BY u.id, u.name, u.created_at ORDER BY 5 DESC, u.created_at`, [c, from, to, zone, person]),
    query(
      `SELECT COALESCE(d.lost_reason, 'No reason') AS reason, count(*)::int AS deals, COALESCE(sum(d.value), 0)::float8 AS value
         FROM deals d WHERE d.company_id = $1 AND d.status = 'lost' AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[])) AND ${closedIn}
        GROUP BY 1 ORDER BY count(*) DESC`, [c, from, to, zone, person]),
    query(
      `SELECT count(*) FILTER (WHERE d.status = 'won')::int AS won, count(*) FILTER (WHERE d.status = 'lost')::int AS lost,
              COALESCE(sum(d.value) FILTER (WHERE d.status = 'won'), 0)::float8 AS "wonValue",
              round(avg(extract(epoch FROM d.closed_at - d.created_at) / 86400) FILTER (WHERE d.status = 'won'))::int AS "cycleDays"
         FROM deals d WHERE d.company_id = $1 AND d.status IN ('won', 'lost') AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[])) AND ${closedIn}`, [c, from, to, zone, person]),
  ]);
  const t = totals.rows[0];
  const known = new Set(stages.map(s => s.name));
  const byStage = [...stages.map(s => ({ stage: s.name, chance: s.chance, ...(open.rows.find(r => r.stage === s.name) ?? { deals: 0, value: 0, weighted: 0 }) })),
    ...open.rows.filter(r => !known.has(r.stage)).map(r => ({ ...r, chance: 0 }))];
  const rate = (w, l) => (w + l ? Math.round((w / (w + l)) * 100) : null);
  return {
    summary: { openDeals: byStage.reduce((a, s) => a + s.deals, 0), openValue: byStage.reduce((a, s) => a + s.value, 0), weighted: byStage.reduce((a, s) => a + s.weighted, 0),
      won: t.won, lost: t.lost, wonValue: t.wonValue, winRate: rate(t.won, t.lost), averageDeal: t.won ? t.wonValue / t.won : null, cycleDays: t.cycleDays },
    byStage,
    months: months.rows,
    people: people.rows.map(p => ({ ...p, winRate: rate(p.won, p.lost), averageDeal: p.won ? p.wonValue / p.won : null })),
    reasons: reasons.rows,
  };
}

// ---------- the manager's live view ----------
// only: the ids to show (null = everyone).
export async function liveTeam(user, only = null) {
  const zone = zoneOf(user), c = user.companyId;
  const { noAnswer, closed } = typesOf(user);
  const { rows } = await query(
    `SELECT u.id, u.name, u.role, u.daily_call_target AS target,
            (SELECT count(*)::int FROM call_logs x WHERE x.user_id = u.id AND (x.created_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date) AS calls,
            (SELECT count(*)::int FROM call_logs x WHERE x.user_id = u.id AND (x.created_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date
               AND NOT (x.status = ANY($3::text[]))) AS connected,
            (SELECT COALESCE(sum(x.duration_sec), 0)::int FROM call_logs x WHERE x.user_id = u.id AND (x.created_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date) AS "talkSeconds",
            (SELECT max(x.created_at) FROM call_logs x WHERE x.user_id = u.id) AS "lastCallAt",
            (SELECT l.name FROM call_logs x JOIN leads l ON l.id = x.lead_id WHERE x.user_id = u.id ORDER BY x.created_at DESC LIMIT 1) AS "lastLead",
            (SELECT count(*)::int FROM phone_calls p WHERE p.user_id = u.id AND p.ended_at IS NULL AND p.created_at > now() - interval '1 hour') AS "onCloudCall",
            (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND l.assigned_to = u.id AND l.next_call_at < now() - interval '15 minutes'
               AND NOT (l.status = ANY($4::text[]))) AS missed,
            (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND l.assigned_to = u.id AND l.next_call_at >= now()
               AND (l.next_call_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date AND NOT (l.status = ANY($4::text[]))) AS "dueLater",
            (SELECT count(*)::int FROM tasks t WHERE t.user_id = u.id AND t.done_at IS NULL AND t.due_at < now()) AS "lateTasks",
            (SELECT count(*)::int FROM leads l WHERE l.company_id = $1 AND l.assigned_to = u.id AND NOT (l.status = ANY($4::text[]))
               AND NOT EXISTS (SELECT 1 FROM call_logs x WHERE x.lead_id = l.id)) AS untouched
       FROM users u WHERE u.company_id = $1 AND u.active AND ($5::uuid[] IS NULL OR u.id = ANY($5::uuid[])) ORDER BY u.created_at`,
    [c, zone, noAnswer, closed, only]);
  const now = Date.now();
  const people = rows.map(m => {
    const idle = m.lastCallAt ? Math.round((now - new Date(m.lastCallAt).getTime()) / 6e4) : null;
    const state = m.onCloudCall ? 'on_call' : idle !== null && idle <= 15 ? 'calling' : idle !== null && idle <= 60 ? 'recent' : 'idle';
    return { ...m, idleMinutes: idle, state };
  });
  const sum = k => people.reduce((a, p) => a + p[k], 0);
  return {
    at: new Date().toISOString(),
    summary: { active: people.filter(p => p.state === 'on_call' || p.state === 'calling').length, people: people.length, calls: sum('calls'), connected: sum('connected'), missed: sum('missed'), lateTasks: sum('lateTasks') },
    people,
  };
}
