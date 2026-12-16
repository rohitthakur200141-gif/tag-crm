import * as XLSX from 'xlsx';
import { query } from '@/lib/db';
import { route, fail } from '@/lib/api';
import { maskLeads } from '@/lib/leads';
import { audit } from '@/lib/audit';
import { DEAL_COLUMNS, DEAL_FROM, DEAL_VISIBLE, visibleArgs } from '@/lib/sales';

// GET: every deal you can see (open, won and lost) as an Excel file. Works even after the plan ends.
export const GET = route(async ({ user }) => {
  if (!user.perms.export) return fail('You don’t have permission to download deals. Ask an admin.', 403);
  let { rows } = await query(`SELECT ${DEAL_COLUMNS} FROM ${DEAL_FROM} WHERE ${DEAL_VISIBLE} ORDER BY d.created_at DESC LIMIT 50000`, visibleArgs(user));
  rows = maskLeads(user, rows, 'leadPhone');
  audit(user, 'export.deals', `${rows.length} deal${rows.length === 1 ? '' : 's'}`);
  const zone = user.timeZone || 'Asia/Kolkata';
  const day = d => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(d)) : '');
  const table = rows.map(d => ({
    Deal: d.title, 'Value (₹)': d.value, 'Cost (₹)': d.cost, 'Profit (₹)': d.value - d.cost,
    Status: d.status === 'open' ? 'Open' : d.status === 'won' ? 'Won' : 'Lost', Stage: d.status === 'open' ? d.stage : '',
    'Lost reason': d.lostReason ?? '', 'Lost note': d.lostNote ?? '', 'Expected close': d.expectedClose ? day(d.expectedClose + 'T12:00:00Z') : '',
    'Closed on': day(d.closedAt), Lead: d.leadName ?? '', 'Lead phone': d.leadPhone ?? '', Account: d.accountName ?? '', Owner: d.ownerName ?? '', 'Added on': day(d.createdAt),
  }));
  const sheet = XLSX.utils.json_to_sheet(table.length ? table : [{ Deal: '', 'Value (₹)': '' }]);
  const cols = Object.keys(table[0] ?? { Deal: 1 });
  sheet['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(c.length + 2, ...table.slice(0, 200).map(r => String(r[c] ?? '').length + 1))) }));
  const phoneCol = cols.indexOf('Lead phone');
  if (phoneCol >= 0) for (let i = 0; i < table.length; i++) { const ref = XLSX.utils.encode_cell({ r: i + 1, c: phoneCol }); if (sheet[ref]) sheet[ref].t = 's'; }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Deals');
  const company = user.companyName.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-') || 'deals';
  return new Response(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="${company}-deals-${new Date().toISOString().slice(0, 10)}.xlsx"` } });
}, { anyPlan: true });
