import 'server-only';
import { query } from './db';
import { PLANS } from './plans';
import { AUDIT_ACTIONS } from './audit';
import { MAX_SWITCHES, WINDOW_DAYS, deviceLabel } from './devices';
import { COMPANY_SHOWS, ENQUIRY_STATES, LOG_GROUPS, PEOPLE_SHOWS, STATES } from './admin-kinds';

// Everything the admin panel (/admin) shows, across all companies. Days are days in India.
// What customers keep in TAG CRM belongs to them (see the website's privacy policy): their leads, deals and messages are only
// counted here, never shown by name or number.

export const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const dayOf = col => `(${col} AT TIME ZONE 'Asia/Kolkata')::date`;
// Between two days ($n::date), written so the index on the time can be used.
const within = (col, from, to) => `${col} >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND ${col} < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`;
const isoDay = col => `to_char(${col}, 'YYYY-MM-DD')`;

// One of STATES (lib/admin-kinds.js).
export const STATE = `(CASE WHEN c.blocked_at IS NOT NULL THEN 'blocked' WHEN c.plan = 'trial' AND c.trial_started_at IS NULL THEN 'waiting'
  WHEN c.plan_expires_at > now() OR COALESCE(c.grace_until > now(), false) THEN (CASE WHEN c.plan = 'trial' THEN 'trial' ELSE 'plan' END) ELSE 'ended' END)`;
// Real money only: test payments are listed, but never added up.
const REAL = `provider NOT LIKE '%test%'`;
// Paid orders, with those of companies that were deleted.
const PAID = `(SELECT company_id, provider, amount_paise, paid_at FROM payments WHERE status = 'paid'
  UNION ALL SELECT NULL, provider, amount_paise, paid_at FROM payments_kept)`;
const OWNER = col => `(SELECT u.${col} FROM users u WHERE u.company_id = c.id AND u.role = 'owner' ORDER BY u.created_at LIMIT 1)`;
const LAST_USED = `(SELECT max(d.last_at) FROM user_days d WHERE d.company_id = c.id)`;
const like = q => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
const PAGE = 50;

// ---------- overview ----------
// Long periods are drawn by week or month, so the lines stay readable.
const stepFor = days => (days <= 45 ? 'day' : days <= 190 ? 'week' : 'month');

async function totals(from, to) {
  const { rows: [t] } = await query(
    `SELECT (SELECT count(*)::int FROM users WHERE ${within('created_at', '$1', '$2')}) AS people,
            (SELECT count(*)::int FROM companies WHERE ${within('created_at', '$1', '$2')}) AS companies,
            (SELECT count(DISTINCT user_id)::int FROM user_days WHERE day BETWEEN $1::date AND $2::date) AS active,
            (SELECT count(*)::int FROM call_logs WHERE ${within('created_at', '$1', '$2')}) AS calls,
            (SELECT count(*)::int FROM leads WHERE ${within('created_at', '$1', '$2')}) AS leads,
            (SELECT count(*)::int FROM enquiries WHERE ${within('created_at', '$1', '$2')}) AS enquiries,
            (SELECT COALESCE(sum(amount_paise), 0)::float8 / 100 FROM ${PAID} p WHERE ${REAL} AND ${within('paid_at', '$1', '$2')}) AS money`, [from, to]);
  return t;
}

export async function overview(days) {
  const { rows: [range] } = await query(`SELECT ${isoDay(TODAY)} AS today, ${isoDay(`${TODAY} - ($1::int - 1)`)} AS "from", ${isoDay(`${TODAY} - $1::int`)} AS "beforeTo", ${isoDay(`${TODAY} - (2 * $1::int - 1)`)} AS "beforeFrom"`, [days]);
  const step = stepFor(days);
  const bucket = col => `date_trunc($3::text, ${col} AT TIME ZONE 'Asia/Kolkata')::date`;
  const [now, period, before, trend, plans, ending, quiet, joined, enquiries] = await Promise.all([
    query(
      `SELECT (SELECT count(*)::int FROM users) AS logins,
              (SELECT count(*)::int FROM users u JOIN companies c ON c.id = u.company_id WHERE u.active AND c.blocked_at IS NULL) AS people,
              (SELECT count(*)::int FROM companies) AS companies,
              (SELECT count(*)::int FROM leads) AS leads,
              (SELECT count(*)::int FROM call_logs) AS calls,
              (SELECT count(*)::int FROM user_days WHERE day = ${TODAY}) AS today,
              (SELECT count(*)::int FROM users u JOIN companies c ON c.id = u.company_id WHERE u.active AND c.blocked_at IS NULL AND NOT EXISTS (SELECT 1 FROM user_days d WHERE d.user_id = u.id AND d.day = ${TODAY})) AS "notToday",
              (SELECT count(*)::int FROM user_days WHERE day = ${TODAY} - 1) AS yesterday,
              (SELECT count(*)::int FROM user_days WHERE last_at > now() - interval '10 minutes') AS online,
              (SELECT count(*)::int FROM call_logs WHERE ${within('created_at', TODAY, TODAY)}) AS "callsToday",
              (SELECT count(*)::int FROM leads WHERE ${within('created_at', TODAY, TODAY)}) AS "leadsToday",
              (SELECT count(*)::int FROM enquiries WHERE status = 'new') AS "newEnquiries",
              (SELECT COALESCE(sum(amount_paise), 0)::float8 / 100 FROM ${PAID} p WHERE ${REAL}) AS money`),
    totals(range.from, range.today), totals(range.beforeFrom, range.beforeTo),
    query(
      `WITH b AS (SELECT generate_series(date_trunc($3::text, $1::date::timestamp), $2::date::timestamp, ('1 ' || $3)::interval)::date AS day),
            a AS (SELECT date_trunc($3::text, day::timestamp)::date AS day, count(DISTINCT user_id)::int AS n FROM user_days WHERE day BETWEEN $1::date AND $2::date GROUP BY 1),
            u AS (SELECT ${bucket('created_at')} AS day, count(*)::int AS n FROM users WHERE ${within('created_at', '$1', '$2')} GROUP BY 1),
            c AS (SELECT ${bucket('created_at')} AS day, count(*)::int AS n FROM companies WHERE ${within('created_at', '$1', '$2')} GROUP BY 1),
            k AS (SELECT ${bucket('created_at')} AS day, count(*)::int AS n FROM call_logs WHERE ${within('created_at', '$1', '$2')} GROUP BY 1),
            l AS (SELECT ${bucket('created_at')} AS day, count(*)::int AS n FROM leads WHERE ${within('created_at', '$1', '$2')} GROUP BY 1),
            m AS (SELECT ${bucket('paid_at')} AS day, sum(amount_paise)::float8 / 100 AS n FROM ${PAID} p WHERE ${REAL} AND ${within('paid_at', '$1', '$2')} GROUP BY 1)
       SELECT ${isoDay('b.day')} AS day, COALESCE(a.n, 0) AS active, COALESCE(u.n, 0) AS people, COALESCE(c.n, 0) AS companies, COALESCE(k.n, 0) AS calls,
              COALESCE(l.n, 0) AS leads, COALESCE(m.n, 0) AS money,
              (SELECT count(*)::int FROM users x WHERE ${dayOf('x.created_at')} < (b.day::timestamp + ('1 ' || $3)::interval)::date) AS total
         FROM b LEFT JOIN a ON a.day = b.day LEFT JOIN u ON u.day = b.day LEFT JOIN c ON c.day = b.day LEFT JOIN k ON k.day = b.day LEFT JOIN l ON l.day = b.day LEFT JOIN m ON m.day = b.day
        ORDER BY b.day`, [range.from, range.today, step]),
    query(`SELECT ${STATE} AS state, c.plan, count(*)::int AS n FROM companies c GROUP BY 1, 2`),
    // Trials and plans about to end, or that ended this week, and that won't renew by themselves: worth a call.
    query(
      `SELECT c.id, c.name, ${STATE} AS state, c.plan, c.plan_expires_at AS ends, ${OWNER('name')} AS owner, ${OWNER('phone')} AS phone, ${OWNER('email')} AS email
         FROM companies c WHERE c.blocked_at IS NULL AND c.trial_started_at IS NOT NULL AND c.plan_expires_at BETWEEN now() - interval '7 days' AND now() + interval '3 days'
          AND NOT EXISTS (SELECT 1 FROM mandates m WHERE m.company_id = c.id AND m.status = 'active')
        ORDER BY (c.plan_expires_at < now()), c.plan_expires_at LIMIT 8`),
    // They could use it, but nobody there has for five days or more.
    query(
      `SELECT * FROM (SELECT c.id, c.name, ${STATE} AS state, ${LAST_USED} AS "lastActive", c.created_at AS joined, ${OWNER('name')} AS owner, ${OWNER('phone')} AS phone, ${OWNER('email')} AS email FROM companies c) x
        WHERE state IN ('trial', 'plan') AND COALESCE("lastActive", joined) < now() - interval '5 days' ORDER BY "lastActive" NULLS FIRST LIMIT 8`),
    query(
      `SELECT u.id, u.name, u.email, u.phone, u.created_at AS joined, u.role, c.id AS "companyId", c.name AS company, c.industry FROM users u JOIN companies c ON c.id = u.company_id
        ORDER BY u.created_at DESC LIMIT 6`),
    query(`SELECT id, name, phone, email, company, service, ${isoDay('day')} AS day, time, created_at AS "createdAt" FROM enquiries WHERE status = 'new' ORDER BY created_at DESC LIMIT 6`),
  ]);
  return {
    days, step, from: range.from, to: range.today, now: now.rows[0], period, before, trend: trend.rows, plans: planShares(plans.rows),
    ending: ending.rows, quiet: quiet.rows, joined: joined.rows, enquiries: enquiries.rows,
  };
}

// Companies by plan: the plan's name while it runs, otherwise how the company stands.
function planShares(rows) {
  const out = new Map();
  for (const r of rows) {
    const label = r.state === 'plan' ? PLANS[r.plan]?.name ?? r.plan : STATES[r.state];
    out.set(label, (out.get(label) ?? 0) + r.n);
  }
  return [...out].map(([label, value]) => ({ label, value }));
}

// ---------- people ----------
const showPeople = {
  all: 'true',
  today: `d.day = ${TODAY}`,
  nottoday: `(d.day IS NULL OR d.day < ${TODAY}) AND u.active AND c.blocked_at IS NULL`,
  week: `d.day > ${TODAY} - 7`,
  away: `(d.day IS NULL OR d.day <= ${TODAY} - 7) AND u.active AND c.blocked_at IS NULL`,
  never: 'd.day IS NULL',
  off: '(NOT u.active OR c.blocked_at IS NOT NULL)',
};
const PEOPLE = `users u JOIN companies c ON c.id = u.company_id
  LEFT JOIN LATERAL (SELECT x.day, x.last_at, x.beats FROM user_days x WHERE x.user_id = u.id ORDER BY x.day DESC LIMIT 1) d ON true`;
const PEOPLE_MATCH = `($1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1 OR c.name ILIKE $1 OR ($2::text <> '' AND regexp_replace(COALESCE(u.phone, ''), '\\D', '', 'g') LIKE '%' || $2 || '%'))
  AND ($3::text IS NULL OR ($3 = 'owner') = (u.role = 'owner'))`;

export async function people({ q = '', show = 'all', role = null, page = 0, all = false }) {
  const digits = q.replace(/\D/g, '');
  const match = [q ? like(q) : null, digits.length >= 4 ? digits : '', role];
  const [{ rows }, { rows: [counts] }] = await Promise.all([
    query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.active, u.language, u.created_at AS joined, (u.email_verified_at IS NOT NULL) AS verified, (u.google_sub IS NOT NULL) AS google,
              (u.totp_enabled_at IS NOT NULL) AS "twoFactor", c.id AS "companyId", c.name AS company, c.industry, c.plan, ${STATE} AS state,
              d.last_at AS "lastActive", (d.day = ${TODAY}) AS "today", (SELECT count(*)::int FROM user_days x WHERE x.user_id = u.id AND x.day > ${TODAY} - 30) AS "days30"
         FROM ${PEOPLE} WHERE ${PEOPLE_MATCH} AND ${showPeople[show]}
        ORDER BY ${show === 'all' ? 'u.created_at DESC' : show === 'nottoday' || show === 'away' ? 'd.last_at NULLS LAST, u.created_at' : 'd.last_at DESC NULLS LAST, u.created_at DESC'}, u.id
        LIMIT $4 OFFSET $5`, [...match, all ? 20000 : PAGE + 1, all ? 0 : page * PAGE]),
    query(`SELECT ${Object.keys(PEOPLE_SHOWS).map(s => `count(*) FILTER (WHERE ${showPeople[s]})::int AS "${s}"`).join(', ')} FROM ${PEOPLE} WHERE ${PEOPLE_MATCH}`, match),
  ]);
  return { rows: all ? rows : rows.slice(0, PAGE), more: !all && rows.length > PAGE, page, counts };
}

// One person: who they are, their devices, the last 30 days and what they did (only the kinds of activity named in SAFE below).
export async function person(id) {
  const { rows: [u] } = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.active, u.language, u.created_at AS joined, u.email_verified_at AS "verifiedAt", (u.google_sub IS NOT NULL) AS google, u.password_set AS "passwordSet",
            u.totp_enabled_at AS "twoFactorAt", u.platform_admin AS "platformAdmin", c.id AS "companyId", c.name AS company, c.industry, c.plan, ${STATE} AS state,
            (SELECT max(last_at) FROM user_days d WHERE d.user_id = u.id) AS "lastActive", (SELECT count(*)::int FROM user_days d WHERE d.user_id = u.id) AS "daysUsed",
            (SELECT count(*)::int FROM call_logs k WHERE k.user_id = u.id) AS calls, (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id) AS leads,
            (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now()) AS sessions
       FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = $1`, [id]);
  if (!u) return null;
  const [devices, switches, days, log] = await Promise.all([
    query('SELECT kind, user_agent AS ua, created_at AS since, last_seen_at AS "lastSeen" FROM user_devices WHERE user_id = $1 ORDER BY kind DESC', [id]),
    query(`SELECT kind, count(*)::int AS n FROM device_events WHERE user_id = $1 AND event = 'switch' AND created_at > now() - make_interval(days => $2) GROUP BY kind`, [id, WINDOW_DAYS]),
    monthOf('d.user_id = $1', id),
    activityLog({ userId: id, limit: 30 }),
  ]);
  return { ...u, devices: devices.rows.map(({ ua, ...d }) => ({ ...d, label: deviceLabel(ua) })), switches: Object.fromEntries(switches.rows.map(r => [r.kind, r.n])), switchLimit: MAX_SWITCHES, switchDays: WINDOW_DAYS, days, log: log.items };
}

// The last 30 days, one item a day: how many people used it and for about how many minutes.
async function monthOf(where, id) {
  const { rows } = await query(
    `SELECT ${isoDay('b.day')} AS day, count(d.user_id)::int AS people, COALESCE(sum(d.beats), 0)::int * 5 AS minutes
       FROM (SELECT generate_series(${TODAY} - 29, ${TODAY}, interval '1 day')::date AS day) b LEFT JOIN user_days d ON d.day = b.day AND ${where} GROUP BY b.day ORDER BY b.day`, [id]);
  return rows;
}

// ---------- companies ----------
const quiet = `state IN ('trial', 'plan') AND COALESCE("lastActive", joined) < now() - interval '5 days'`;
const showCompanies = { all: 'true', plan: `state = 'plan'`, trial: `state = 'trial'`, ended: `state = 'ended'`, waiting: `state = 'waiting'`, quiet, blocked: `state = 'blocked'` };
const COMPANY_SORT = { new: 'joined DESC', active: '"lastActive" DESC NULLS LAST', ends: 'ends', leads: 'leads DESC', calls: 'calls DESC', name: 'lower(name)' };
const COMPANIES = `(SELECT c.id, c.name, c.industry, c.plan, c.seats, c.plan_expires_at AS ends, c.created_at AS joined, ${STATE} AS state, c.automations_on AS automation, (c.admin_note <> '') AS noted,
    ${OWNER('name')} AS owner, ${OWNER('phone')} AS phone, ${OWNER('email')} AS email, ${LAST_USED} AS "lastActive",
    (SELECT count(*)::int FROM users u WHERE u.company_id = c.id AND u.active) AS people, (SELECT count(*)::int FROM leads l WHERE l.company_id = c.id) AS leads,
    (SELECT count(*)::int FROM call_logs k WHERE k.company_id = c.id) AS calls,
    (SELECT COALESCE(sum(p.amount_paise), 0)::float8 / 100 FROM payments p WHERE p.company_id = c.id AND p.status = 'paid' AND ${REAL}) AS paid,
    EXISTS (SELECT 1 FROM mandates m WHERE m.company_id = c.id AND m.status = 'active') AS autopay FROM companies c) x`;
const COMPANY_MATCH = `($1::text IS NULL OR name ILIKE $1 OR EXISTS (SELECT 1 FROM users u WHERE u.company_id = x.id AND (u.name ILIKE $1 OR u.email ILIKE $1 OR ($2::text <> '' AND regexp_replace(COALESCE(u.phone, ''), '\\D', '', 'g') LIKE '%' || $2 || '%'))))`;

export async function companies({ q = '', show = 'all', sort = 'new', page = 0, all = false }) {
  const digits = q.replace(/\D/g, '');
  const match = [q ? like(q) : null, digits.length >= 4 ? digits : ''];
  const [{ rows }, { rows: [counts] }] = await Promise.all([
    query(`SELECT * FROM ${COMPANIES} WHERE ${COMPANY_MATCH} AND ${showCompanies[show]} ORDER BY ${COMPANY_SORT[sort]}, id LIMIT $3 OFFSET $4`, [...match, all ? 20000 : PAGE + 1, all ? 0 : page * PAGE]),
    query(`SELECT ${Object.keys(COMPANY_SHOWS).map(s => `count(*) FILTER (WHERE ${showCompanies[s]})::int AS "${s}"`).join(', ')} FROM ${COMPANIES} WHERE ${COMPANY_MATCH}`, match),
  ]);
  return { rows: all ? rows : rows.slice(0, PAGE), more: !all && rows.length > PAGE, page, counts };
}

// What a company keeps in TAG CRM: only how much of it.
const HOLDS = [
  ['Leads', 'leads'], ['Calls noted', 'call_logs'], ['Deals', 'deals'], ['Quotations and invoices', 'documents'], ['Tasks', 'tasks'], ['Messages', 'messages'], ['Message templates', 'templates'],
  ['Brochures and products', 'properties'], ['Visits and meetings', 'site_visits'], ['Lead sources', 'lead_sources'], ['Automation rules', 'automations'], ['Customer requests', 'tickets'],
];
export async function company(id) {
  const { rows: [c] } = await query(
    `SELECT x.*, c.blocked_at AS "blockedAt", c.blocked_reason AS "blockedReason", c.admin_note AS note, c.trial_started_at AS "trialStartedAt", c.time_zone AS zone, (c.logo IS NOT NULL) AS logo
       FROM ${COMPANIES} JOIN companies c ON c.id = x.id WHERE x.id = $1`, [id]);
  if (!c) return null;
  const [team, holds, payments, mandate, days, log] = await Promise.all([
    query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.active, (u.email_verified_at IS NOT NULL) AS verified, d.last_at AS "lastActive", COALESCE(d.day = ${TODAY}, false) AS today
         FROM users u LEFT JOIN LATERAL (SELECT day, last_at FROM user_days x WHERE x.user_id = u.id ORDER BY day DESC LIMIT 1) d ON true
        WHERE u.company_id = $1 ORDER BY (u.role = 'owner') DESC, u.active DESC, u.created_at`, [id]),
    query(`SELECT ${HOLDS.map(([, table], i) => `(SELECT count(*)::int FROM ${table} WHERE company_id = $1) AS h${i}`).join(', ')}`, [id]),
    query(`SELECT id, plan, seats, period, amount_paise::float8 / 100 AS amount, status, provider, via, provider_payment_id AS reference, created_at AS "createdAt", paid_at AS "paidAt" FROM payments WHERE company_id = $1 ORDER BY created_at DESC LIMIT 50`, [id]),
    query(`SELECT plan, seats, amount_paise::float8 / 100 AS amount, activated_at AS since FROM mandates WHERE company_id = $1 AND status = 'active'`, [id]),
    monthOf('d.company_id = $1', id),
    activityLog({ companyId: id, limit: 30 }),
  ]);
  return { ...c, team: team.rows, holds: HOLDS.map(([label], i) => ({ label, value: holds.rows[0]['h' + i] })), payments: payments.rows.map(payment), mandate: mandate.rows[0] ?? null, days, log: log.items };
}

// ---------- activity ----------
// Who used TAG CRM on a day and who didn't, the hours they used it in, and the 30 days up to today.
export async function activity(day) {
  const { rows: [{ today }] } = await query(`SELECT ${isoDay(TODAY)} AS today`);
  const at = day && day <= today ? day : today;
  const [active, away, series] = await Promise.all([
    query(
      `SELECT u.id, u.name, u.phone, u.email, u.role, c.id AS "companyId", c.name AS company, d.first_at AS "firstAt", d.last_at AS "lastAt", d.beats * 5 AS minutes, d.hours,
              (d.last_at > now() - interval '10 minutes') AS online, (SELECT count(*)::int FROM call_logs k WHERE k.user_id = u.id AND ${within('k.created_at', '$1', '$1')}) AS calls
         FROM user_days d JOIN users u ON u.id = d.user_id JOIN companies c ON c.id = u.company_id WHERE d.day = $1::date ORDER BY d.last_at DESC LIMIT 2000`, [at]),
    query(
      `SELECT u.id, u.name, u.phone, u.email, u.role, u.created_at AS joined, c.id AS "companyId", c.name AS company,
              (SELECT max(d.last_at) FROM user_days d WHERE d.user_id = u.id AND d.day < $1::date) AS "lastActive"
         FROM users u JOIN companies c ON c.id = u.company_id
        WHERE u.active AND c.blocked_at IS NULL AND ${dayOf('u.created_at')} <= $1::date AND NOT EXISTS (SELECT 1 FROM user_days d WHERE d.user_id = u.id AND d.day = $1::date)
        ORDER BY "lastActive" DESC NULLS LAST, u.created_at DESC LIMIT 2000`, [at]),
    query(
      `SELECT ${isoDay('b.day')} AS day, (SELECT count(*)::int FROM user_days d WHERE d.day = b.day) AS active,
              (SELECT count(*)::int FROM users u JOIN companies c ON c.id = u.company_id WHERE ${dayOf('u.created_at')} <= b.day AND (u.active OR ${dayOf('u.deactivated_at')} > b.day) AND (c.blocked_at IS NULL OR ${dayOf('c.blocked_at')} > b.day)
                 AND NOT EXISTS (SELECT 1 FROM user_days d WHERE d.user_id = u.id AND d.day = b.day)) AS away
         FROM (SELECT generate_series(${TODAY} - 29, ${TODAY}, interval '1 day')::date AS day) b ORDER BY b.day`),
  ]);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, people: active.rows.filter(r => r.hours & (1 << hour)).length }));
  return { day: at, today, active: active.rows.map(({ hours: _, ...r }) => r), away: away.rows, hours, series: series.rows };
}

// The activity log of every company. The details are left out where they could name one of the customer's own leads.
const SAFE = /^(auth|billing|team|teams|settings|security|support|export)\.|^privacy\.change$/;
export async function activityLog({ companyId = null, userId = null, group = null, q = '', before = null, limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT a.id, a.user_id AS "userId", a.user_name AS "userName", a.action, a.detail, a.created_at AS "createdAt", c.id AS "companyId", c.name AS company
       FROM audit_log a JOIN companies c ON c.id = a.company_id
      WHERE ($1::uuid IS NULL OR a.company_id = $1) AND ($2::uuid IS NULL OR a.user_id = $2) AND ($3::text IS NULL OR a.action ~ $3) AND ($4::text IS NULL OR a.user_name ILIKE $4 OR c.name ILIKE $4)
        AND ($5::bigint IS NULL OR a.id < $5) ORDER BY a.id DESC LIMIT $6`, [companyId, userId, group ? LOG_GROUPS[group][1] : null, q ? like(q) : null, before, limit]);
  return { items: rows.map(r => ({ ...r, id: Number(r.id), label: AUDIT_ACTIONS[r.action] ?? r.action, detail: SAFE.test(r.action) ? r.detail : '' })), more: rows.length === limit };
}

// ---------- payments ----------
const payment = p => ({ ...p, planName: PLANS[p.plan]?.name ?? p.plan, test: /test/.test(p.provider), auto: /-auto$/.test(p.provider), byHand: p.provider === 'manual' });

export async function payments({ q = '', status = null, page = 0, all = false }) {
  const [{ rows }, { rows: [sum] }, months, mandates] = await Promise.all([
    query(
      `SELECT * FROM (SELECT p.id, p.company_id AS "companyId", c.name AS company, u.name AS "payer", u.phone, p.plan, p.seats, p.period, p.amount_paise::float8 / 100 AS amount, p.status, p.provider, p.via,
                             p.provider_payment_id AS reference, p.created_at AS "createdAt", p.paid_at AS "paidAt" FROM payments p JOIN companies c ON c.id = p.company_id LEFT JOIN users u ON u.id = p.user_id
                       UNION ALL SELECT id, NULL, company_name || ' (deleted)', NULL, NULL, plan, seats, period, amount_paise::float8 / 100, 'paid', provider, via, provider_payment_id, paid_at, paid_at FROM payments_kept) x
        WHERE ($1::text IS NULL OR company ILIKE $1 OR payer ILIKE $1 OR reference ILIKE $1) AND ($2::text IS NULL OR status = $2)
        ORDER BY "createdAt" DESC, id LIMIT $3 OFFSET $4`, [q ? like(q) : null, status, all ? 20000 : PAGE + 1, all ? 0 : page * PAGE]),
    query(
      `SELECT COALESCE(sum(amount_paise), 0)::float8 / 100 AS total, count(*)::int AS paid,
              COALESCE(sum(amount_paise) FILTER (WHERE date_trunc('month', paid_at AT TIME ZONE 'Asia/Kolkata') = date_trunc('month', ${TODAY}::timestamp)), 0)::float8 / 100 AS "thisMonth",
              COALESCE(sum(amount_paise) FILTER (WHERE date_trunc('month', paid_at AT TIME ZONE 'Asia/Kolkata') = date_trunc('month', ${TODAY}::timestamp) - interval '1 month'), 0)::float8 / 100 AS "lastMonth",
              (SELECT count(*)::int FROM payments WHERE status = 'created' AND ${REAL} AND created_at > now() - interval '7 days') AS unfinished,
              (SELECT count(*)::int FROM payments WHERE status = 'failed' AND ${REAL}) AS failed
         FROM ${PAID} p WHERE ${REAL}`),
    query(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, COALESCE(sum(p.amount_paise), 0)::float8 / 100 AS money, count(p.amount_paise)::int AS n
         FROM (SELECT generate_series(date_trunc('month', ${TODAY}::timestamp) - interval '11 months', date_trunc('month', ${TODAY}::timestamp), interval '1 month') AS month) m
         LEFT JOIN ${PAID} p ON ${REAL} AND date_trunc('month', p.paid_at AT TIME ZONE 'Asia/Kolkata') = m.month GROUP BY m.month ORDER BY m.month`),
    query(
      `SELECT m.id, m.company_id AS "companyId", c.name AS company, m.plan, m.seats, m.amount_paise::float8 / 100 AS amount, m.status, m.end_reason AS reason, m.activated_at AS since, m.ended_at AS "endedAt", c.plan_expires_at AS ends, m.provider
         FROM mandates m JOIN companies c ON c.id = m.company_id WHERE m.status <> 'created' ORDER BY (m.status = 'active') DESC, m.created_at DESC LIMIT 100`),
  ]);
  return {
    rows: (all ? rows : rows.slice(0, PAGE)).map(payment), more: !all && rows.length > PAGE, page, sum, months: months.rows,
    mandates: mandates.rows.map(m => ({ ...m, planName: PLANS[m.plan]?.name ?? m.plan, test: /test/.test(m.provider) })),
  };
}

// ---------- enquiries ----------
export async function enquiries({ q = '', status = null, page = 0, all = false }) {
  const digits = q.replace(/\D/g, '');
  const match = [q ? like(q) : null, digits.length >= 4 ? digits : ''];
  const MATCH = `($1::text IS NULL OR name ILIKE $1 OR email ILIKE $1 OR company ILIKE $1 OR service ILIKE $1 OR ($2::text <> '' AND regexp_replace(phone, '\\D', '', 'g') LIKE '%' || $2 || '%'))`;
  const [{ rows }, { rows: [counts] }] = await Promise.all([
    query(
      `SELECT id, source, service, name, phone, email, company, industry, size, region, page, message, ${isoDay('day')} AS day, time, status, note, created_at AS "createdAt",
              (SELECT u.id FROM users u WHERE (enquiries.email <> '' AND lower(u.email) = lower(enquiries.email)) OR (enquiries.phone <> '' AND right(regexp_replace(COALESCE(u.phone, ''), '\\D', '', 'g'), 10) = right(regexp_replace(enquiries.phone, '\\D', '', 'g'), 10)) LIMIT 1) AS "userId"
         FROM enquiries WHERE ${MATCH} AND ($3::text IS NULL OR status = $3) ORDER BY (status = 'new') DESC, created_at DESC, id LIMIT $4 OFFSET $5`, [...match, status, all ? 20000 : PAGE + 1, all ? 0 : page * PAGE]),
    query(`SELECT count(*)::int AS "all", ${Object.keys(ENQUIRY_STATES).map(s => `count(*) FILTER (WHERE status = '${s}')::int AS "${s}"`).join(', ')} FROM enquiries WHERE ${MATCH}`, match),
  ]);
  return { rows: all ? rows : rows.slice(0, PAGE), more: !all && rows.length > PAGE, page, counts };
}

// ---------- how TAG CRM is used ----------
// For each part of the CRM, how many companies have used it at least once.
const PARTS = [
  ['Added leads', 'SELECT company_id FROM leads'], ['Noted calls', 'SELECT company_id FROM call_logs'], ['Deals', 'SELECT company_id FROM deals'], ['Quotations and invoices', 'SELECT company_id FROM documents'],
  ['Tasks', 'SELECT company_id FROM tasks'], ['Reminders', 'SELECT company_id FROM reminders'], ['Brochures and products', 'SELECT company_id FROM properties'], ['Shared a brochure link', 'SELECT company_id FROM property_shares WHERE sent_at IS NOT NULL'],
  ['Visits and meetings', 'SELECT company_id FROM site_visits'], ['Website lead form', `SELECT company_id FROM lead_sources WHERE kind = 'website'`], ['Other lead sources', `SELECT company_id FROM lead_sources WHERE kind <> 'website'`],
  ['Own WhatsApp or email', 'SELECT company_id FROM channels'], ['Automation switched on', 'SELECT id FROM companies WHERE automations_on'], ['Customer pages', 'SELECT company_id FROM portals'], ['Customer requests', 'SELECT company_id FROM tickets'],
  ['Added teammates', `SELECT company_id FROM users WHERE role <> 'owner'`], ['Sales targets', 'SELECT company_id FROM targets'], ['Phone notifications', 'SELECT company_id FROM push_subscriptions'], ['Own logo', 'SELECT id FROM companies WHERE logo IS NOT NULL'],
];
export async function usage() {
  const [[all], parts, industries, languages, signIn, devices, sources, heat, top] = await Promise.all([
    query('SELECT count(*)::int AS companies, (SELECT count(*)::int FROM users) AS people FROM companies').then(r => r.rows),
    query(`SELECT ${PARTS.map(([, sql], i) => `(SELECT count(DISTINCT x.id)::int FROM (${sql.replace(/^SELECT (\w+) /, 'SELECT $1 AS id ')}) x) AS p${i}`).join(', ')}`),
    query('SELECT industry, count(*)::int AS n FROM companies GROUP BY 1 ORDER BY 2 DESC'),
    query(`SELECT COALESCE(language, 'en') AS language, count(*)::int AS n FROM users GROUP BY 1 ORDER BY 2 DESC`),
    query(
      `SELECT count(*) FILTER (WHERE google_sub IS NOT NULL)::int AS google, count(*) FILTER (WHERE google_sub IS NULL)::int AS password, count(*) FILTER (WHERE totp_enabled_at IS NOT NULL)::int AS "twoFactor",
              count(*) FILTER (WHERE email_verified_at IS NOT NULL)::int AS verified, count(*) FILTER (WHERE COALESCE(phone, '') <> '')::int AS phone FROM users`),
    query('SELECT kind, user_agent AS ua FROM user_devices'),
    query('SELECT kind, count(DISTINCT company_id)::int AS companies, sum(received)::int AS leads FROM lead_sources GROUP BY 1 ORDER BY 3 DESC, 2 DESC'),
    // Weekday (1 = Monday) by hour, over the last 30 days.
    query(`SELECT extract(isodow FROM d.day)::int AS day, h AS hour, count(*)::int AS people FROM user_days d, generate_series(0, 23) h WHERE d.day > ${TODAY} - 30 AND (d.hours & (1 << h)) <> 0 GROUP BY 1, 2`),
    query(
      `SELECT c.id, c.name, (SELECT count(*)::int FROM call_logs k WHERE k.company_id = c.id AND k.created_at > now() - interval '30 days') AS calls,
              (SELECT count(*)::int FROM leads l WHERE l.company_id = c.id AND l.created_at > now() - interval '30 days') AS leads,
              (SELECT count(DISTINCT d.day)::int FROM user_days d WHERE d.company_id = c.id AND d.day > ${TODAY} - 30) AS days
         FROM companies c ORDER BY days DESC, calls DESC, leads DESC LIMIT 10`),
  ]);
  const labels = new Map();
  for (const d of devices.rows) { const label = deviceLabel(d.ua); labels.set(label, (labels.get(label) ?? 0) + 1); }
  return {
    ...all, parts: PARTS.map(([label], i) => ({ label, value: parts.rows[0]['p' + i] })).sort((a, b) => b.value - a.value), industries: industries.rows, languages: languages.rows, signIn: signIn.rows[0],
    devices: [...labels].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value), phones: devices.rows.filter(d => d.kind === 'phone').length, computers: devices.rows.filter(d => d.kind === 'computer').length,
    sources: sources.rows, heat: heat.rows, top: top.rows.filter(t => t.days || t.calls || t.leads),
  };
}
