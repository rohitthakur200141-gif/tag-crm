import 'server-only';
import crypto from 'node:crypto';
import { query, transaction } from './db';
import { text } from './api';
import { findDeal, mayEdit } from './sales';
import { GSTIN, GST_RATES, GST_STATES, PAYMENT_MODES, computeTotals, financialYear } from './invoicing';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const validDay = v => DAY.test(v ?? '') && !Number.isNaN(Date.parse(v));
export const todayIn = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone || 'Asia/Kolkata' }).format(new Date());

// A deal the user can see; with `edit`, one they may also change (their own, or with the "edit other people's deals" switch).
export async function dealFor(user, id, { edit = false } = {}) {
  const deal = await findDeal(user, id);
  if (!deal) return { error: 'Deal not found.', status: 404 };
  if (edit && !mayEdit(user, deal)) return { error: `This deal belongs to ${deal.ownerName ?? 'someone else'}. You don’t have permission to change it.`, status: 403 };
  return { deal };
}

// ---------- company billing details ----------
export const BILLING_FIELDS = ['legalName', 'gstin', 'pan', 'address', 'state', 'phone', 'email', 'bankName', 'accountName', 'accountNumber', 'ifsc', 'branch', 'upi', 'terms', 'quotePrefix', 'invoicePrefix', 'receiptPrefix'];

export async function billingOf(companyId) {
  const { rows: [c] } = await query('SELECT name, billing, (logo IS NOT NULL) AS "hasLogo", logo_updated_at AS "logoAt", time_zone AS zone FROM companies WHERE id = $1', [companyId]);
  const b = c?.billing ?? {};
  return { ...b, legalName: b.legalName || c?.name || '', quotePrefix: b.quotePrefix || 'QT', invoicePrefix: b.invoicePrefix || 'INV', receiptPrefix: b.receiptPrefix || 'RC',
    companyName: c?.name, hasLogo: c?.hasLogo, logoAt: c?.logoAt, zone: c?.zone || 'Asia/Kolkata' };
}

export function cleanBilling(body) {
  const out = {};
  for (const k of BILLING_FIELDS) out[k] = text(String(body?.[k] ?? ''), k === 'terms' || k === 'address' ? 1500 : 120);
  out.gstin = out.gstin.toUpperCase().replace(/\s/g, '');
  if (out.gstin && !GSTIN.test(out.gstin)) return { error: 'That GSTIN doesn’t look right. It has 15 characters, like 27ABCDE1234F1Z5.' };
  if (out.gstin && !out.state) out.state = out.gstin.slice(0, 2);
  if (out.gstin && out.state !== out.gstin.slice(0, 2)) return { error: 'The state doesn’t match the first two digits of the GSTIN.' };
  if (out.state && !GST_STATES.some(([c]) => c === out.state)) return { error: 'Choose your state.' };
  out.pan = out.pan.toUpperCase();
  if (out.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(out.pan)) return { error: 'A PAN looks like ABCDE1234F.' };
  out.ifsc = out.ifsc.toUpperCase();
  if (out.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(out.ifsc)) return { error: 'An IFSC looks like HDFC0001234.' };
  for (const k of ['quotePrefix', 'invoicePrefix', 'receiptPrefix']) {
    out[k] = out[k].toUpperCase();
    if (out[k] && !/^[A-Z0-9-]{1,8}$/.test(out[k])) return { error: 'Number prefixes use up to 8 letters or digits, like INV.' };
  }
  return { billing: out };
}

// The next number for a kind in the date's financial year: "INV/2026-27/0007". Gapless per company and year.
export async function nextNumber(q, companyId, kind, prefix, dayIso) {
  const fy = financialYear(dayIso);
  const { rows: [r] } = await q(
    `INSERT INTO doc_counters (company_id, kind, fy, next) VALUES ($1, $2, $3, 2)
     ON CONFLICT (company_id, kind, fy) DO UPDATE SET next = doc_counters.next + 1 RETURNING next - 1 AS n`,
    [companyId, kind, fy]);
  return `${prefix}/${fy}/${String(r.n).padStart(4, '0')}`;
}

// ---------- quotes and invoices ----------
export const DOC_COLUMNS = `d.id, d.kind, d.deal_id AS "dealId", d.quote_id AS "quoteId", d.number, d.status, to_char(d.issue_date, 'YYYY-MM-DD') AS "issueDate",
  to_char(d.due_date, 'YYYY-MM-DD') AS "dueDate", d.customer, d.items, d.totals, d.notes, d.terms, d.token, d.sent_at AS "sentAt", d.decided_at AS "decidedAt",
  d.created_at AS "createdAt", u.name AS "createdByName",
  (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p WHERE p.invoice_id = d.id) AS paid`;

export async function findDoc(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const { rows: [d] } = await query(`SELECT ${DOC_COLUMNS} FROM documents d LEFT JOIN users u ON u.id = d.created_by WHERE d.id = $1 AND d.company_id = $2`, [id, user.companyId]);
  if (!d) return null;
  const { deal } = await dealFor(user, d.dealId);
  return deal ? { ...d, deal } : null;
}

// Checks what was typed for a quote or invoice. Returns { values } or { error }.
export async function readDoc(user, body) {
  const billing = await billingOf(user.companyId);
  const c = body.customer ?? {};
  const customer = {
    name: text(c.name ?? '', 160), phone: text(c.phone ?? '', 30), email: text(c.email ?? '', 160), address: text(c.address ?? '', 600),
    gstin: text(c.gstin ?? '', 20).toUpperCase().replace(/\s/g, ''), state: text(c.state ?? '', 2),
  };
  if (!customer.name) return { error: 'Enter the customer’s name.' };
  if (customer.gstin && !GSTIN.test(customer.gstin)) return { error: 'The customer’s GSTIN doesn’t look right.' };
  if (customer.gstin && !customer.state) customer.state = customer.gstin.slice(0, 2);
  if (customer.state && !GST_STATES.some(([s]) => s === customer.state)) return { error: 'Choose the customer’s state.' };
  const raw = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!raw.length) return { error: 'Add at least one item.' };
  const items = [];
  for (const it of raw) {
    const name = text(it?.name ?? '', 200);
    const qty = Number(it?.qty), rate = Number(it?.rate), discount = Number(it?.discount || 0), gst = Number(it?.gst || 0);
    if (!name) return { error: 'Every item needs a name.' };
    if (!(qty > 0) || qty > 1e6) return { error: `Check the quantity for “${name}”.` };
    if (!(rate >= 0) || rate > 1e11) return { error: `Check the rate for “${name}”.` };
    if (!(discount >= 0 && discount <= 100)) return { error: `The discount for “${name}” is a % between 0 and 100.` };
    if (!GST_RATES.includes(gst)) return { error: `Choose a GST rate for “${name}”.` };
    items.push({ name, hsn: text(it?.hsn ?? '', 12), unit: text(it?.unit ?? '', 12), qty, rate, discount, gst });
  }
  // Same state as the company (or either unknown): CGST + SGST. Different states: IGST.
  const intra = !customer.state || !billing.state || customer.state === billing.state;
  const totals = computeTotals(items, { intra });
  delete totals.lines;
  const issueDate = validDay(body.issueDate) ? body.issueDate : todayIn(billing.zone);
  const dueDate = body.dueDate ? (validDay(body.dueDate) ? body.dueDate : undefined) : null;
  if (dueDate === undefined) return { error: 'Choose a valid date.' };
  return { values: { customer, items, totals, issueDate, dueDate, notes: text(body.notes ?? '', 2000), terms: text(body.terms ?? billing.terms ?? '', 3000) }, billing };
}

export const newDocToken = () => crypto.randomBytes(18).toString('base64url');

// The customer details to start a quote with: from the deal's lead and account.
export async function customerFromDeal(user, deal) {
  const { rows: [l] } = deal.leadId
    ? await query('SELECT name, phone, email, details FROM leads WHERE id = $1 AND company_id = $2', [deal.leadId, user.companyId]) : { rows: [] };
  const d = l?.details ?? {};
  const pick = (...keys) => keys.map(k => Object.entries(d).find(([x]) => x.toLowerCase() === k)?.[1]).find(Boolean) ?? '';
  return { name: deal.accountName || l?.name || deal.title, phone: l?.phone ?? '', email: l?.email ?? '', address: pick('address', 'city', 'location'), gstin: pick('gstin', 'gst'), state: '' };
}

// A public document (shared link) with what the customer page needs.
export async function docByToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token ?? '')) return null;
  const { rows: [d] } = await query(`SELECT ${DOC_COLUMNS}, d.company_id AS "companyId" FROM documents d LEFT JOIN users u ON u.id = d.created_by WHERE d.token = $1 AND d.status <> 'draft'
    AND NOT EXISTS (SELECT 1 FROM companies c WHERE c.id = d.company_id AND c.blocked_at IS NOT NULL)`, [token]);
  return d ?? null;
}

// ---------- payments ----------
export async function scheduleFor(user, dealId) {
  const [inst, pays] = await Promise.all([
    query(`SELECT i.id, i.name, to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", i.amount::float8 AS amount,
                  (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p WHERE p.instalment_id = i.id) AS paid
             FROM instalments i WHERE i.deal_id = $1 AND i.company_id = $2 ORDER BY i.due_date, i.created_at`, [dealId, user.companyId]),
    query(`SELECT p.id, p.amount::float8 AS amount, to_char(p.paid_on, 'YYYY-MM-DD') AS "paidOn", p.mode, p.reference, p.note, p.receipt_number AS "receiptNumber",
                  p.instalment_id AS "instalmentId", i.name AS "instalmentName", p.invoice_id AS "invoiceId", d.number AS "invoiceNumber", u.name AS "byName", p.created_at AS "createdAt"
             FROM payments_in p LEFT JOIN instalments i ON i.id = p.instalment_id LEFT JOIN documents d ON d.id = p.invoice_id LEFT JOIN users u ON u.id = p.created_by
            WHERE p.deal_id = $1 AND p.company_id = $2 ORDER BY p.paid_on DESC, p.created_at DESC`, [dealId, user.companyId]),
  ]);
  const today = todayIn(user.timeZone);
  const instalments = inst.rows.map(i => ({ ...i, due: Math.max(0, i.amount - i.paid),
    state: i.paid >= i.amount ? 'paid' : i.dueDate < today ? 'overdue' : i.paid > 0 ? 'part' : 'due' }));
  const received = pays.rows.reduce((a, p) => a + p.amount, 0);
  const planned = instalments.reduce((a, i) => a + i.amount, 0);
  return { instalments, payments: pays.rows, received, planned, overdue: instalments.filter(i => i.state === 'overdue').reduce((a, i) => a + i.due, 0) };
}

export function readPayment(body) {
  const amount = Number(body?.amount);
  if (!(amount > 0) || amount > 1e11) return { error: 'Enter the amount received.' };
  if (!validDay(body?.paidOn)) return { error: 'Choose the date it was received.' };
  const mode = PAYMENT_MODES.includes(body?.mode) ? body.mode : null;
  if (!mode) return { error: 'Choose how it was paid.' };
  return { values: { amount: Math.round(amount * 100) / 100, paidOn: body.paidOn, mode, reference: text(body.reference ?? '', 80), note: text(body.note ?? '', 300) } };
}

export async function recordPayment(user, deal, v, { instalmentId = null, invoiceId = null }) {
  const billing = await billingOf(user.companyId);
  return transaction(async q => {
    const receipt = await nextNumber(q, user.companyId, 'receipt', billing.receiptPrefix, v.paidOn);
    const { rows: [p] } = await q(
      `INSERT INTO payments_in (company_id, deal_id, instalment_id, invoice_id, amount, paid_on, mode, reference, note, receipt_number, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, receipt_number AS "receiptNumber"`,
      [user.companyId, deal.id, instalmentId, invoiceId, v.amount, v.paidOn, v.mode, v.reference, v.note, receipt, user.id]);
    return p;
  });
}

// ---------- reminders (run by the scheduler) ----------
// Instalments: three days before (to the deal owner), and the day after it was due (owner and admins). Each once.
// Renewals: 30, 7 and 1 days before, and on the day (owner; admins on the day). Each once.
export async function processDuesAndRenewals() {
  let sent = 0;
  const remind = async (companyId, userIds, leadId, text) => {
    for (const uid of new Set(userIds.filter(Boolean))) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())', [companyId, uid, leadId, text.slice(0, 300)]);
  };
  const admins = async companyId => (await query(`SELECT id FROM users WHERE company_id = $1 AND active AND role IN ('owner', 'admin')`, [companyId])).rows.map(r => r.id);

  const { rows: dues } = await query(
    `SELECT i.id, i.company_id AS "companyId", i.name, i.amount::float8 AS amount, to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", i.alerts,
            d.title, d.owner_id AS "ownerId", d.lead_id AS "leadId",
            (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p WHERE p.instalment_id = i.id) AS paid,
            (i.due_date - (now() AT TIME ZONE c.time_zone)::date) AS "daysLeft"
       FROM instalments i JOIN deals d ON d.id = i.deal_id JOIN companies c ON c.id = i.company_id
      WHERE c.blocked_at IS NULL AND i.due_date BETWEEN (now() AT TIME ZONE c.time_zone)::date - 60 AND (now() AT TIME ZONE c.time_zone)::date + 3
        AND NOT (CASE WHEN i.due_date < (now() AT TIME ZONE c.time_zone)::date THEN 'overdue' ELSE 'soon' END = ANY(i.alerts))
        AND i.amount > (SELECT COALESCE(sum(p.amount), 0) FROM payments_in p WHERE p.instalment_id = i.id)
      LIMIT 2000`);
  for (const i of dues) {
    const left = i.amount - i.paid;
    if (left <= 0) continue;
    const stage = i.daysLeft >= 0 && i.daysLeft <= 3 ? 'soon' : i.daysLeft < 0 ? 'overdue' : null;
    if (!stage || i.alerts.includes(stage)) continue;
    const { rowCount } = await query('UPDATE instalments SET alerts = array_append(alerts, $2) WHERE id = $1 AND NOT ($2 = ANY(alerts))', [i.id, stage]);
    if (!rowCount) continue;
    const amt = '₹' + Math.round(left).toLocaleString('en-IN');
    if (stage === 'soon') await remind(i.companyId, [i.ownerId], i.leadId, `Payment due ${i.daysLeft === 0 ? 'today' : `in ${i.daysLeft} day${i.daysLeft === 1 ? '' : 's'}`}: ${i.name}, ${amt} (${i.title})`);
    else await remind(i.companyId, [i.ownerId, ...(await admins(i.companyId))], i.leadId, `Payment overdue: ${i.name}, ${amt} (${i.title}), due ${i.dueDate}`);
    sent++;
  }

  const { rows: renewals } = await query(
    `SELECT d.id, d.company_id AS "companyId", d.title, d.owner_id AS "ownerId", d.lead_id AS "leadId", d.renewal_alerts AS alerts,
            to_char(d.renewal_date, 'YYYY-MM-DD') AS "renewalDate", (d.renewal_date - (now() AT TIME ZONE c.time_zone)::date) AS "daysLeft"
       FROM deals d JOIN companies c ON c.id = d.company_id
      WHERE c.blocked_at IS NULL AND d.status = 'won' AND d.renewal_date BETWEEN (now() AT TIME ZONE c.time_zone)::date AND (now() AT TIME ZONE c.time_zone)::date + 30 LIMIT 2000`);
  for (const d of renewals) {
    const stage = [0, 1, 7, 30].find(n => d.daysLeft <= n);
    const key = `${d.renewalDate}:${stage}`;
    if (stage === undefined || d.alerts.includes(key)) continue;
    const { rowCount } = await query('UPDATE deals SET renewal_alerts = array_append(renewal_alerts, $2) WHERE id = $1 AND NOT ($2 = ANY(renewal_alerts))', [d.id, key]);
    if (!rowCount) continue;
    await remind(d.companyId, stage === 0 ? [d.ownerId, ...(await admins(d.companyId))] : [d.ownerId], d.leadId,
      `Renewal ${d.daysLeft === 0 ? 'is today' : `in ${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'}`}: ${d.title} (${d.renewalDate})`);
    sent++;
  }
  return sent;
}

// Why a document can't be edited any more, or null.
export function mayChange(doc) {
  if (doc.kind === 'quote' && ['accepted', 'rejected'].includes(doc.status)) return 'This quotation was already accepted or rejected. Make a new one.';
  if (doc.kind === 'invoice' && doc.status !== 'draft') return 'Issued invoices can’t be changed. Cancel it and make a new one.';
  return null;
}

// ---------- after-sale checklist ----------
export async function checklistItems(companyId, dealId) {
  const { rows } = await query(`SELECT c.id, c.text, c.done_at AS "doneAt", u.name AS "doneBy" FROM deal_tasks c LEFT JOIN users u ON u.id = c.done_by
                                  WHERE c.deal_id = $1 AND c.company_id = $2 ORDER BY c.position, c.created_at`, [dealId, companyId]);
  return rows;
}

