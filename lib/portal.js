import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { query, transaction } from './db';
import { billingOf, newDocToken, scheduleFor } from './after-sale';
import { BOOKING_COLUMNS } from './realty';
import { sendEmail } from './email';
import { fireWebhooks } from './webhooks';
import { setupOf } from './industries';

// The customer portal: one private link per deal. Everything here is read by people who are NOT signed in,
// so every query is limited to the portal's own deal (and its company), and internal things (notes, costs,
// commission, other people's numbers) are never selected.

const sha = v => createHash('sha256').update(v).digest('hex');
export const newPortalToken = () => randomBytes(24).toString('base64url');
const TOKEN = /^[A-Za-z0-9_-]{30,40}$/;
const CODE_MINUTES = 15;
const SESSION_DAYS = 30;

// A live portal with its deal, lead and company. null if the link is wrong or switched off.
export async function portalByToken(token) {
  if (!TOKEN.test(token ?? '')) return null;
  const { rows: [p] } = await query(
    `SELECT pt.id, pt.company_id AS "companyId", pt.deal_id AS "dealId", pt.require_code AS "requireCode", pt.token,
            d.title, d.value::float8 AS value, d.status, d.stage, d.lead_id AS "leadId", d.owner_id AS "ownerId",
            l.name AS "leadName", l.email AS "leadEmail", a.name AS "accountName",
            o.name AS "ownerName", o.phone AS "ownerPhone", o.email AS "ownerEmail",
            c.name AS "companyName", c.industry, c.stages, c.fields, c.time_zone AS zone
       FROM portals pt JOIN deals d ON d.id = pt.deal_id JOIN companies c ON c.id = pt.company_id
       LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN accounts a ON a.id = d.account_id LEFT JOIN users o ON o.id = d.owner_id AND o.active
      WHERE pt.token = $1 AND pt.active AND c.blocked_at IS NULL`, [token]);
  return p ?? null;
}

const cookieName = portal => `tag_portal_${portal.id.slice(0, 8)}`;

// Whether this browser may see the portal: always, unless the company asked for an emailed code first.
export async function portalUnlocked(portal) {
  if (!portal.requireCode) return true;
  const value = (await cookies()).get(cookieName(portal))?.value;
  if (!value || value.length > 100) return false;
  const { rows } = await query('SELECT 1 FROM portal_sessions WHERE token_hash = $1 AND portal_id = $2 AND expires_at > now()', [sha(value), portal.id]);
  return rows.length > 0;
}

export async function logPortal(portal, action = 'open', detail = null) {
  try {
    const h = await headers();
    const ip = (h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || '').slice(0, 60) || null;
    await query('INSERT INTO portal_views (portal_id, action, detail, ip, user_agent) VALUES ($1, $2, $3, $4, $5)',
      [portal.id, action, detail ? String(detail).slice(0, 300) : null, ip, (h.get('user-agent') ?? '').slice(0, 300) || null]);
    if (action === 'open') await query('UPDATE portals SET opens = opens + 1, opened_at = now() WHERE id = $1', [portal.id]);
  } catch (e) { console.error('portal log', e); }
}

const maskEmail = email => {
  const [name, domain] = String(email ?? '').split('@');
  return domain ? `${name.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, name.length - 2)))}@${domain}` : '';
};
export const portalEmailHint = portal => maskEmail(portal.leadEmail);

// Emails a 6-digit code to the customer (the lead's email). At most 5 emails per 15 minutes per portal.
export async function sendPortalCode(portal) {
  if (!portal.leadEmail) return { error: 'There’s no email address for you yet. Ask your contact to add it.', status: 409 };
  const { rows: [old] } = await query('SELECT sends, created_at AS "createdAt" FROM portal_codes WHERE portal_id = $1', [portal.id]);
  const recent = old && Date.now() - new Date(old.createdAt).getTime() < CODE_MINUTES * 6e4;
  if (recent && old.sends >= 5) return { error: 'We’ve sent several codes already. Check your spam folder, or try again in 15 minutes.', status: 429 };
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  await query(
    `INSERT INTO portal_codes (portal_id, code_hash, expires_at) VALUES ($1, $2, $3)
     ON CONFLICT (portal_id) DO UPDATE SET code_hash = $2, expires_at = $3, tries = 0,
       sends = CASE WHEN portal_codes.created_at > now() - interval '15 minutes' THEN portal_codes.sends + 1 ELSE 1 END,
       created_at = CASE WHEN portal_codes.created_at > now() - interval '15 minutes' THEN portal_codes.created_at ELSE now() END`,
    [portal.id, sha(`${portal.id}:${code}`), new Date(Date.now() + CODE_MINUTES * 6e4)]);
  const first = String(portal.leadName ?? '').split(' ')[0] || 'there';
  const text = `Hi ${first},\n\nYour code to open your ${portal.companyName} customer page is ${code}. It works for ${CODE_MINUTES} minutes.\n\nIf you didn’t ask for it, you can ignore this email.\n\n${portal.companyName}`;
  const html = `<!doctype html><html><body style="margin:0;background:#e8f1fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#1844b5;padding:18px 28px;color:#ffffff;font-weight:800;font-size:18px">${esc(portal.companyName)}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 12px;font-size:22px">Your code</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#2d3543">Hi ${esc(first)}, use this code to open your customer page. It works for ${CODE_MINUTES} minutes.</p>
<p style="margin:0 0 18px;font-size:34px;font-weight:800;letter-spacing:.3em">${code}</p>
<p style="margin:0;font-size:13px;color:#4d5d76">If you didn’t ask for it, you can ignore this email.</p></td></tr></table></td></tr></table></body></html>`;
  const sent = await sendEmail({ to: portal.leadEmail, subject: `${code} is your code for ${portal.companyName}`, html, text });
  if (!sent.ok) return { error: 'We couldn’t send the email right now. Please try again in a few minutes.', status: 503 };
  await logPortal(portal, 'code_sent');
  return { ok: true, emailHint: maskEmail(portal.leadEmail) };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Checks the code; on success this browser stays unlocked for 30 days.
export async function verifyPortalCode(portal, code) {
  const clean = String(code ?? '').replace(/\D/g, '');
  const { rows: [c] } = await query('SELECT code_hash AS hash, tries, expires_at AS "expiresAt" FROM portal_codes WHERE portal_id = $1', [portal.id]);
  if (!c || new Date(c.expiresAt) < new Date()) return { error: 'That code has expired. Ask for a new one.', status: 410 };
  if (c.tries >= 5) return { error: 'Too many wrong codes. Ask for a new one.', status: 429 };
  if (clean.length !== 6 || sha(`${portal.id}:${clean}`) !== c.hash) {
    await query('UPDATE portal_codes SET tries = tries + 1 WHERE portal_id = $1', [portal.id]);
    return { error: 'That code isn’t right. Check the newest email.', status: 400 };
  }
  await query('DELETE FROM portal_codes WHERE portal_id = $1', [portal.id]);
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await query('INSERT INTO portal_sessions (token_hash, portal_id, expires_at) VALUES ($1, $2, $3)', [sha(token), portal.id, expires]);
  (await cookies()).set(cookieName(portal), token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', expires });
  await logPortal(portal, 'code_ok');
  return { ok: true };
}

// Everything the customer page shows.
export async function portalData(portal) {
  const ctx = { companyId: portal.companyId, timeZone: portal.zone || 'Asia/Kolkata' };
  const [billing, schedule, docs, files, tickets, visits, booking] = await Promise.all([
    billingOf(portal.companyId),
    scheduleFor(ctx, portal.dealId),
    query(`SELECT id, kind, number, status, to_char(issue_date, 'YYYY-MM-DD') AS "issueDate", to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
                  (totals ->> 'total')::float8 AS total, token
             FROM documents WHERE deal_id = $1 AND company_id = $2 AND status NOT IN ('draft', 'cancelled')
            ORDER BY issue_date DESC, created_at DESC`, [portal.dealId, portal.companyId]),
    query(`SELECT id, kind, name, mime, size, created_at AS "createdAt" FROM deal_files
            WHERE deal_id = $1 AND company_id = $2 AND in_portal ORDER BY created_at DESC`, [portal.dealId, portal.companyId]),
    query(`SELECT id, number, subject, status, created_at AS "createdAt", updated_at AS "updatedAt", closed_at AS "closedAt"
             FROM tickets WHERE deal_id = $1 AND company_id = $2 AND source = 'portal' ORDER BY created_at DESC LIMIT 30`, [portal.dealId, portal.companyId]),
    portal.leadId ? query(
      `SELECT v.id, v.scheduled_at AS "scheduledAt", v.status, v.pickup, v.pickup_address AS "pickupAddress", p.name AS "projectName", h.name AS "hostName"
         FROM site_visits v LEFT JOIN projects p ON p.id = v.project_id LEFT JOIN users h ON h.id = v.user_id
        WHERE v.lead_id = $1 AND v.company_id = $2 AND v.status <> 'cancelled' AND v.scheduled_at > now() - interval '90 days'
        ORDER BY v.scheduled_at DESC LIMIT 10`, [portal.leadId, portal.companyId]) : { rows: [] },
    query(`SELECT ${BOOKING_COLUMNS}, p.name AS "projectName" FROM bookings b JOIN deals d ON d.id = b.deal_id LEFT JOIN partners pt ON pt.id = b.partner_id
             LEFT JOIN users u ON u.id = b.created_by LEFT JOIN projects p ON p.id = b.project_id
            WHERE b.deal_id = $1 AND b.company_id = $2 AND b.status = 'active' ORDER BY b.created_at DESC LIMIT 1`, [portal.dealId, portal.companyId]),
  ]);
  // Quotes and invoices open on their existing customer page (/d/<token>); give older ones a link now.
  for (const d of docs.rows) {
    if (d.token) continue;
    d.token = newDocToken();
    await query('UPDATE documents SET token = $2 WHERE id = $1 AND token IS NULL', [d.id, d.token]);
  }
  const b = booking.rows[0];
  return {
    company: { name: billing.legalName || portal.companyName, phone: billing.phone || null, email: billing.email || null, hasLogo: billing.hasLogo },
    contact: portal.ownerName ? { name: portal.ownerName, phone: portal.ownerPhone || billing.phone || null, email: portal.ownerEmail } : null,
    customer: { name: portal.accountName || portal.leadName || portal.title },
    deal: { title: portal.title, value: portal.value, status: portal.status },
    terms: setupOf(portal).terms,
    booking: b ? { id: b.id, number: b.number, bookingDate: b.bookingDate, unit: b.unit, total: b.total, projectName: b.projectName } : null,
    schedule: {
      instalments: schedule.instalments.map(i => ({ id: i.id, name: i.name, dueDate: i.dueDate, amount: i.amount, paid: i.paid, due: i.due, state: i.state })),
      payments: schedule.payments.map(p => ({ id: p.id, amount: p.amount, paidOn: p.paidOn, mode: p.mode, receiptNumber: p.receiptNumber, instalmentName: p.instalmentName })),
      received: schedule.received, planned: schedule.planned, overdue: schedule.overdue,
    },
    documents: docs.rows,
    files: files.rows,
    tickets: tickets.rows,
    visits: visits.rows,
  };
}

// A support request from the portal: a ticket on the deal, given to the deal's owner, who is told at once.
export async function raiseFromPortal(portal, subject, description) {
  const t = await transaction(async q => {
    await q('SELECT id FROM companies WHERE id = $1 FOR UPDATE', [portal.companyId]);
    const { rows: [{ n }] } = await q('SELECT COALESCE(max(number), 0)::int + 1 AS n FROM tickets WHERE company_id = $1', [portal.companyId]);
    const { rows: [row] } = await q(
      `INSERT INTO tickets (company_id, number, deal_id, lead_id, subject, description, priority, assigned_to, source)
       VALUES ($1, $2, $3, $4, $5, $6, 'normal', $7, 'portal') RETURNING id, number`,
      [portal.companyId, n, portal.dealId, portal.leadId, subject, description, portal.ownerId]);
    return row;
  });
  if (portal.ownerId) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
    [portal.companyId, portal.ownerId, portal.leadId, `New request #${t.number} from ${portal.leadName ?? 'a customer'} (customer page): ${subject}`]);
  fireWebhooks(portal.companyId, 'ticket.created', { id: t.id, number: t.number, subject, priority: 'normal', deal: portal.title, lead: portal.leadName, by: 'customer portal' });
  await logPortal(portal, 'request', `#${t.number} ${subject}`);
  return t;
}

// For the deal page: the portal (if one was made) and its recent visits.
export async function portalForDeal(companyId, dealId) {
  const { rows: [p] } = await query(
    `SELECT id, token, active, require_code AS "requireCode", opens, opened_at AS "openedAt", created_at AS "createdAt"
       FROM portals WHERE deal_id = $1 AND company_id = $2`, [dealId, companyId]);
  if (!p) return null;
  const { rows: views } = await query(
    `SELECT action, detail, created_at AS "createdAt" FROM portal_views WHERE portal_id = $1 ORDER BY created_at DESC LIMIT 15`, [p.id]);
  return { ...p, views };
}
