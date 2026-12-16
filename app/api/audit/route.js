import { query } from '@/lib/db';
import { route, json, fail, parseDate } from '@/lib/api';
import { AUDIT_ACTIONS, audit } from '@/lib/audit';
import { isId } from '@/lib/sales';

// GET ?action=&user=&before=<id>&from=&to=&format=csv: the activity log, newest first (100 at a time, or the whole log as CSV, up to 200,000 rows). Owners and admins.
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const action = sp.get('action') || null;
  if (action && !(action in AUDIT_ACTIONS) && !/^[a-z]+$/.test(action)) return fail('Unknown activity.');
  const who = sp.get('user') || null;
  if (who && !isId(who)) return fail('Unknown teammate.');
  const before = Number(sp.get('before')) || null;
  const csv = sp.get('format') === 'csv';
  const from = parseDate(sp.get('from')), to = parseDate(sp.get('to'));
  if (from === undefined || to === undefined) return fail('Pick a valid date.');
  // A "to" date covers that whole day.
  const until = to ? new Date(to.getTime() + 864e5) : null;
  const { rows } = await query(
    `SELECT id, user_id AS "userId", user_name AS "userName", action, detail, ip, created_at AS "createdAt" FROM audit_log
      WHERE company_id = $1 AND ($2::text IS NULL OR action = $2 OR action LIKE $2 || '.%' OR ($2 IN ('delete', 'assign') AND action LIKE '%' || $2 || '%')) AND ($3::uuid IS NULL OR user_id = $3) AND ($4::bigint IS NULL OR id < $4)
        AND ($6::timestamptz IS NULL OR created_at >= $6) AND ($7::timestamptz IS NULL OR created_at < $7)
      ORDER BY id DESC LIMIT $5`, [user.companyId, action, who, before, csv ? 200000 : 100, from, until]);
  const items = rows.map(r => ({ ...r, label: AUDIT_ACTIONS[r.action] ?? r.action }));
  if (!csv) return json({ items, actions: AUDIT_ACTIONS, more: rows.length === 100 });
  audit(user, 'export.audit', `${items.length} entr${items.length === 1 ? 'y' : 'ies'}${from || to ? ` (${sp.get('from') || 'start'} to ${sp.get('to') || 'today'})` : ''}`);
  const zone = user.timeZone || 'Asia/Kolkata';
  const when = d => new Intl.DateTimeFormat('en-GB', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const out = '﻿' + [['When', 'Who', 'What', 'Details', 'IP', 'Code'].join(','), ...items.map(r => [when(r.createdAt), r.userName, r.label, r.detail, r.ip, r.action].map(cell).join(','))].join('\r\n');
  return new Response(out, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="activity-log-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'no-store' } });
}, { auth: 'admin', anyPlan: true });
