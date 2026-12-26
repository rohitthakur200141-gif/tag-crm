import 'server-only';
import { query } from './db';
import { accessFor } from './plans';
import { sendEmail } from './email';
import { isConnected, loadChannel } from './channels';
import { callsReport, liveTeam, pipelineReport, today } from './analytics';
import { namesOfType, setupOf } from './industries';
import { money } from './deals';

// The daily or weekly email to owners and admins: yesterday (or last week) in numbers, and what needs attention now.

export const SUMMARY_MODES = ['off', 'daily', 'weekly'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nice = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// A company as the report functions expect a signed-in user to look.
async function companyAsUser(companyId) {
  const { rows: [c] } = await query(
    `SELECT id, name, industry, stages, fields, deal_stages AS "dealStages", lost_reasons AS "lostReasons", time_zone AS "timeZone",
            plan, seats, plan_expires_at AS "planExpiresAt", grace_until AS "graceUntil", summary_mode AS "summaryMode", summary_hour AS "summaryHour"
       FROM companies WHERE id = $1`, [companyId]);
  return c ? { ...c, companyId: c.id, companyName: c.name } : null;
}

export async function buildSummary(companyId, mode) {
  const co = await companyAsUser(companyId);
  if (!co) return null;
  const zone = co.timeZone || 'Asia/Kolkata';
  const to = addDays(today(zone), -1);
  const from = mode === 'weekly' ? addDays(to, -6) : to;
  const range = { from, to, person: null };
  const won = namesOfType(setupOf(co).stages, 'won');
  const [calls, deals, live, leads] = await Promise.all([
    callsReport(co, range), pipelineReport(co, range), liveTeam(co),
    query(`SELECT count(*) FILTER (WHERE (created_at AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date)::int AS new,
                  count(*) FILTER (WHERE status = ANY($5::text[]) AND (stage_changed_at AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date)::int AS converted
             FROM leads WHERE company_id = $1`, [companyId, zone, from, to, won]),
  ]);
  const people = live.people.map(p => ({
    name: p.name,
    calls: calls.people.find(x => x.id === p.id)?.calls ?? 0,
    connected: calls.people.find(x => x.id === p.id)?.connected ?? 0,
    won: deals.people.find(x => x.id === p.id)?.wonValue ?? 0,
    missed: p.missed, lateTasks: p.lateTasks,
  }));
  const topCaller = [...people].sort((a, b) => b.calls - a.calls)[0];
  const topSeller = [...people].sort((a, b) => b.won - a.won)[0];
  return {
    company: co.name, mode, from, to,
    numbers: { newLeads: leads.rows[0].new, converted: leads.rows[0].converted, calls: calls.summary.calls, connected: calls.summary.connected,
      connectRate: calls.summary.connectRate, dealsWon: deals.summary.won, wonValue: deals.summary.wonValue, openValue: deals.summary.openValue },
    attention: { missed: live.summary.missed, lateTasks: live.summary.lateTasks, untouched: live.people.reduce((a, p) => a + p.untouched, 0) },
    topCaller: topCaller?.calls ? topCaller : null, topSeller: topSeller?.won ? topSeller : null,
    people,
  };
}

export function summaryEmail(s, link) {
  const period = s.mode === 'weekly' ? `${nice(s.from)} – ${nice(s.to)}` : nice(s.to);
  const n = s.numbers, a = s.attention;
  const tile = (value, label) => `<td style="padding:10px;background:#edf4fc;border-radius:10px;text-align:center;width:25%"><div style="font-size:20px;font-weight:800;color:#14181d">${esc(value)}</div><div style="font-size:12px;color:#4d5d76">${esc(label)}</div></td>`;
  const row = p => `<tr><td style="padding:7px 8px;border-bottom:1px solid #eee">${esc(p.name)}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;text-align:right">${p.calls}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;text-align:right">${p.connected}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;text-align:right">${esc(money(p.won, true))}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;text-align:right;color:${p.missed ? '#be123c' : '#14181d'}">${p.missed}</td></tr>`;
  const needs = [a.missed && `${a.missed} missed callback${a.missed === 1 ? '' : 's'}`, a.lateTasks && `${a.lateTasks} overdue task${a.lateTasks === 1 ? '' : 's'}`, a.untouched && `${a.untouched} lead${a.untouched === 1 ? '' : 's'} never called`].filter(Boolean);
  const html = `<!doctype html><html><body style="margin:0;background:#e8f1fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 10px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#1844b5;padding:18px 24px;color:#ffffff;font-weight:800;font-size:17px">TAG CRM · ${esc(s.company)}</td></tr>
<tr><td style="padding:22px 24px">
<h1 style="margin:0 0 4px;font-size:20px">${s.mode === 'weekly' ? 'Your week' : 'Yesterday'} in numbers</h1>
<p style="margin:0 0 16px;color:#4d5d76;font-size:14px">${esc(period)}</p>
<table role="presentation" width="100%" cellspacing="6"><tr>${tile(n.newLeads, 'new leads')}${tile(n.calls, 'calls')}${tile(n.connectRate === null ? '–' : n.connectRate + '%', 'connected')}${tile(n.converted, 'converted')}</tr>
<tr>${tile(n.dealsWon, 'deals won')}${tile(money(n.wonValue, true), 'sales')}${tile(money(n.openValue, true), 'open pipeline')}${tile(a.missed, 'missed callbacks')}</tr></table>
${needs.length ? `<p style="margin:18px 0 0;padding:12px 14px;background:#fff4e5;border-radius:10px;font-size:14px"><b>Needs attention now:</b> ${esc(needs.join(', '))}.</p>` : `<p style="margin:18px 0 0;padding:12px 14px;background:#ecfbf1;border-radius:10px;font-size:14px">Nothing overdue right now. 👏</p>`}
${s.topCaller || s.topSeller ? `<p style="margin:14px 0 0;font-size:14px">${s.topCaller ? `Most calls: <b>${esc(s.topCaller.name)}</b> (${s.topCaller.calls}). ` : ''}${s.topSeller ? `Top sales: <b>${esc(s.topSeller.name)}</b> (${esc(money(s.topSeller.won, true))}).` : ''}</p>` : ''}
${s.people.length > 1 ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;font-size:13px"><tr style="color:#4d5d76;text-align:left"><th style="padding:7px 8px">Person</th><th style="padding:7px 8px;text-align:right">Calls</th><th style="padding:7px 8px;text-align:right">Connected</th><th style="padding:7px 8px;text-align:right">Won</th><th style="padding:7px 8px;text-align:right">Missed</th></tr>${s.people.map(row).join('')}</table>` : ''}
${link ? `<p style="margin:20px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#2056c4;color:#ffffff;font-weight:700;text-decoration:none;padding:11px 18px;border-radius:10px">Open the reports</a></p>` : ''}
</td></tr></table>
<p style="font-size:12px;color:#687a97">You get this because you're an owner or admin. Change it in TAG CRM → Settings → Email summary.</p>
</td></tr></table></body></html>`;
  const text = `${s.mode === 'weekly' ? 'Your week' : 'Yesterday'} at ${s.company} (${period})
New leads ${n.newLeads} · Calls ${n.calls} (${n.connectRate ?? 0}% connected) · Converted ${n.converted} · Deals won ${n.dealsWon} (${money(n.wonValue)}) · Open pipeline ${money(n.openValue)}
${needs.length ? 'Needs attention now: ' + needs.join(', ') + '.' : 'Nothing overdue right now.'}
${s.people.map(p => `${p.name}: ${p.calls} calls, ${p.connected} connected, won ${money(p.won)}, ${p.missed} missed`).join('\n')}
${link ? '\nOpen the reports: ' + link : ''}`;
  const subject = `${s.company}: ${s.mode === 'weekly' ? 'weekly' : 'daily'} summary · ${n.calls} calls, ${money(n.wonValue, true)} won`;
  return { subject, html, text };
}

// Sends through the company's own email connection if it has one, else the server's.
async function deliver(companyId, to, mail) {
  const ch = await loadChannel(companyId, 'email');
  if (isConnected('email', ch)) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${ch.secrets.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: ch.settings.from, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
    }).catch(() => null);
    return Boolean(r?.ok);
  }
  return (await sendEmail({ to, ...mail })).ok;
}

export async function sendSummary(companyId, mode, recipients) {
  const s = await buildSummary(companyId, mode);
  if (!s) return { sent: 0 };
  const base = process.env.APP_URL?.replace(/\/+$/, '');
  const mail = summaryEmail(s, base ? `${base}/reports` : null);
  let sent = 0;
  for (const to of recipients) if (await deliver(companyId, to, mail)) sent++;
  return { sent, summary: s };
}

// Called by the scheduler: each company whose summary is due (its local hour has come, not sent today;
// weekly ones on Monday) gets it once. The day is claimed first, so two servers never both send it.
export async function processSummaries() {
  const { rows } = await query(`SELECT id, time_zone AS zone, summary_mode AS mode, summary_hour AS hour, summary_sent_on AS "sentOn",
                                       plan, seats, plan_expires_at AS "planExpiresAt", grace_until AS "graceUntil" FROM companies WHERE summary_mode <> 'off' AND blocked_at IS NULL`);
  let sent = 0;
  for (const c of rows) {
    if (!accessFor(c).active) continue;
    const zone = c.zone || 'Asia/Kolkata';
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date()).map(p => [p.type, p.value]));
    if (Number(parts.hour) < c.hour || (c.mode === 'weekly' && parts.weekday !== 'Mon')) continue;
    const day = today(zone);
    const { rows: claimed } = await query(`UPDATE companies SET summary_sent_on = $2::date WHERE id = $1 AND (summary_sent_on IS NULL OR summary_sent_on < $2::date) RETURNING id`, [c.id, day]);
    if (!claimed.length) continue;
    const { rows: admins } = await query(`SELECT email FROM users WHERE company_id = $1 AND role IN ('owner', 'admin') AND active`, [c.id]);
    sent += (await sendSummary(c.id, c.mode, admins.map(a => a.email))).sent;
  }
  return sent;
}
