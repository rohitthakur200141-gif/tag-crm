import * as XLSX from 'xlsx';
import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { maskLeads } from '@/lib/leads';
import { route, fail, readBody } from '@/lib/api';
import { setupOf } from '@/lib/industries';

const UUID = /^[0-9a-f-]{36}$/i;

// GET ?format=xlsx|csv: every lead you can see. POST { ids, format }: just those leads.
// Works even when the plan has ended: people can always take their data out.
async function exportLeads(user, format, ids) {
  let { rows } = await query(
    `SELECT l.name, l.phone, l.email, l.status, l.chance, l.source, l.tags, l.details, l.next_call_at, l.created_at,
            u.name AS assigned, c.calls, c.last_at, c.last_note, l.job_title,
            (SELECT a.name FROM accounts a WHERE a.id = l.account_id) AS account
       FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS calls, max(created_at) AS last_at,
                (SELECT notes FROM call_logs x WHERE x.lead_id = l.id AND x.notes <> '' ORDER BY x.created_at DESC LIMIT 1) AS last_note
           FROM call_logs WHERE lead_id = l.id) c ON true
      WHERE l.company_id = $1 AND ($2 OR l.assigned_to = ANY($3::uuid[])) AND ($4::uuid[] IS NULL OR l.id = ANY($4::uuid[])) AND l.anonymised_at IS NULL
      ORDER BY l.seq
      LIMIT 50000`,
    [user.companyId, seesAll(user), visibleIds(user), ids],
  );
  rows = maskLeads(user, rows);
  audit(user, 'export.leads', `${rows.length} lead${rows.length === 1 ? '' : 's'} as ${format.toUpperCase()}${user.perms.seePhones ? '' : ' (numbers hidden)'}`);
  const zone = user.timeZone || 'Asia/Kolkata';
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  const when = d => (d ? fmt.format(new Date(d)) : '');
  // The company's own fields first (even when empty), then any other columns leads came with.
  const detailKeys = [...new Set([...setupOf(user).fields.map(f => f.label), ...rows.flatMap(r => Object.keys(r.details ?? {}))])];
  const table = rows.map(r => {
    const row = {
      Name: r.name, Phone: r.phone, Email: r.email ?? '', Stage: r.status, 'Chance %': r.chance ?? '', 'Works at': r.account ?? '', 'Job title': r.job_title ?? '',
      Source: r.source === 'import' ? '' : r.source ?? '', Tags: (r.tags ?? []).join(', '),
      'Assigned to': r.assigned ?? '', 'Next callback': when(r.next_call_at),
      Calls: r.calls ?? 0, 'Last call': when(r.last_at), 'Last note': r.last_note ?? '', 'Added on': when(r.created_at),
    };
    for (const k of detailKeys) if (!(k in row)) row[k] = r.details?.[k] ?? '';
    if (!rows.some(x => x.account || x.job_title)) { delete row['Works at']; delete row['Job title']; }
    return row;
  });

  const company = user.companyName.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-') || 'leads';
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `${company}-leads-${stamp}.${format}`;
  const headers = { 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' };

  if (format === 'csv') {
    // Stop spreadsheet formulas sneaking in through lead data (phone numbers like +91… are left alone).
    const safe = v => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) && !/^\+?[\d\s()-]+$/.test(s) ? "'" + s : s; };
    const cell = v => { const s = safe(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const cols = table.length ? Object.keys(table[0]) : ['Name', 'Phone', 'Email', 'Stage'];
    const csv = '﻿' + [cols.map(cell).join(','), ...table.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
    return new Response(csv, { headers: { ...headers, 'content-type': 'text/csv; charset=utf-8' } });
  }
  const sheet = XLSX.utils.json_to_sheet(table.length ? table : [{ Name: '', Phone: '', Email: '', Stage: '' }]);
  const cols = Object.keys(table[0] ?? { Name: 1 });
  sheet['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(c.length + 2, ...table.slice(0, 200).map(r => String(r[c] ?? '').length + 1))) }));
  // Phone numbers stay text, so Excel doesn't turn them into 9.19876E+11.
  for (let i = 0; i < table.length; i++) { const ref = XLSX.utils.encode_cell({ r: i + 1, c: 1 }); if (sheet[ref]) sheet[ref].t = 's'; }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Leads');
  const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
  return new Response(buffer, { headers: { ...headers, 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } });
}

export const GET = route(async ({ request, user }) => {
  if (!user.perms.export) return fail('You don’t have permission to download leads. Ask an admin.', 403);
  const format = new URL(request.url).searchParams.get('format') === 'csv' ? 'csv' : 'xlsx';
  return exportLeads(user, format, null);
}, { anyPlan: true });

export const POST = route(async ({ request, user }) => {
  if (!user.perms.export) return fail('You don’t have permission to download leads. Ask an admin.', 403);
  const body = await readBody(request);
  const ids = Array.isArray(body?.ids) ? body.ids.filter(id => UUID.test(String(id))).slice(0, 50000) : [];
  if (!ids.length) return fail('Select at least one lead.');
  return exportLeads(user, body.format === 'csv' ? 'csv' : 'xlsx', ids);
}, { anyPlan: true });
