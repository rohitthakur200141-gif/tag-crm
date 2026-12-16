import 'server-only';
import { query, transaction } from './db';
import { audit } from './audit';
import { namesOfType, setupOf } from './industries';
import { privacyOf } from './security-rules';

// India's DPDP Act 2023 and TRAI's Do Not Disturb (NDNC) rules: consent, DND, a person's data on request, and retention.

// Marks leads whose number is on the company's DND scrub list. Called after leads arrive or the list changes.
export async function applyDndList(companyId) {
  const { rowCount } = await query(
    `UPDATE leads l SET dnd = true, dnd_source = 'Scrub list', updated_at = now()
      WHERE l.company_id = $1 AND NOT l.dnd AND l.anonymised_at IS NULL
        AND EXISTS (SELECT 1 FROM dnd_numbers d WHERE d.company_id = $1 AND d.phone_key = l.phone_key)`, [companyId]);
  return rowCount;
}

export { contactWarning } from './security-rules';

const PRIVACY_COLUMNS = `l.consent, l.consent_source AS "consentSource", l.consent_at AS "consentAt", l.dnd, l.dnd_source AS "dndSource"`;
export async function leadPrivacy(companyId, leadId) {
  const { rows: [p] } = await query(`SELECT ${PRIVACY_COLUMNS} FROM leads l WHERE l.id = $1 AND l.company_id = $2`, [leadId, companyId]);
  return p ?? null;
}

// Everything held about one person, for a data request ("send me what you have about me").
export async function personData(user, lead) {
  const c = user.companyId, id = lead.id;
  const [full, calls, messages, tasks, visits, deals, bookings, payments] = await Promise.all([
    query(`SELECT l.name, l.phone, l.email, l.job_title AS "jobTitle", l.status AS stage, l.source, l.tags, l.details, l.created_at AS "addedOn",
                  ${PRIVACY_COLUMNS}, (SELECT a.name FROM accounts a WHERE a.id = l.account_id) AS company
             FROM leads l WHERE l.id = $1 AND l.company_id = $2`, [id, c]),
    query(`SELECT k.created_at AS "when", u.name AS "by", k.status AS outcome, k.notes, k.duration_sec AS "seconds"
             FROM call_logs k LEFT JOIN users u ON u.id = k.user_id WHERE k.lead_id = $1 AND k.company_id = $2 ORDER BY k.created_at`, [id, c]),
    query(`SELECT created_at AS "when", channel, direction, subject, body, status FROM messages WHERE lead_id = $1 AND company_id = $2 ORDER BY created_at`, [id, c]),
    query(`SELECT title, kind, due_at AS "due", done_at AS "done" FROM tasks WHERE lead_id = $1 AND company_id = $2 ORDER BY due_at`, [id, c]),
    query(`SELECT v.scheduled_at AS "when", p.name AS project, v.status, v.outcome, v.pickup, v.pickup_address AS "pickupAddress", v.notes
             FROM site_visits v LEFT JOIN projects p ON p.id = v.project_id WHERE v.lead_id = $1 AND v.company_id = $2 ORDER BY v.scheduled_at`, [id, c]),
    query(`SELECT id, title, value, stage, status, created_at AS "created", closed_at AS "closed" FROM deals WHERE lead_id = $1 AND company_id = $2 ORDER BY created_at`, [id, c]),
    query(`SELECT number, booking_date AS "date", buyers, unit, total, status FROM bookings WHERE lead_id = $1 AND company_id = $2 ORDER BY created_at`, [id, c]),
    query(`SELECT p.paid_on AS "date", p.amount, p.mode, p.receipt_number AS receipt FROM payments_in p JOIN deals d ON d.id = p.deal_id
            WHERE d.lead_id = $1 AND p.company_id = $2 ORDER BY p.paid_on`, [id, c]),
  ]);
  return {
    about: `Personal data held by ${user.companyName} about this person, as of ${new Date().toISOString().slice(0, 10)}.`,
    person: full.rows[0], calls: calls.rows, messages: messages.rows, tasks: tasks.rows,
    siteVisits: visits.rows, deals: deals.rows.map(({ id: _, ...d }) => d), bookings: bookings.rows, payments: payments.rows,
  };
}

// What erasing would keep: deals, bookings and receipts are tax and sale records the law says to keep.
export async function keptRecords(companyId, leadId) {
  const { rows: [r] } = await query(
    `SELECT (SELECT count(*)::int FROM deals WHERE lead_id = $1 AND company_id = $2) AS deals,
            (SELECT count(*)::int FROM bookings WHERE lead_id = $1 AND company_id = $2) AS bookings`, [leadId, companyId]);
  return r;
}

// Erases a person: the lead, its calls, messages, tasks, visits and drips. Deals and bookings stay (tax records),
// no longer linked to the lead. The activity log keeps only a masked number.
export async function eraseLead(user, lead) {
  const masked = String(lead.phone ?? '').replace(/\d(?=\d{3})/g, '•');
  await transaction(async q => {
    await q('UPDATE property_shares SET lead_id = NULL WHERE lead_id = $1', [lead.id]);
    await q('DELETE FROM leads WHERE id = $1 AND company_id = $2', [lead.id, user.companyId]);
  });
  audit(user, 'privacy.erase', `A person’s data was erased (${masked})`);
}

// Removes personal details but keeps the lead row, so reports still count it.
export async function anonymise(companyId, ids, q = query) {
  if (!ids.length) return 0;
  const { rowCount } = await q(
    `UPDATE leads SET name = 'Removed (old lead)', phone = '', phone_key = 'x-' || id::text, alt_keys = '{}', email = NULL, details = '{}'::jsonb,
                      tags = '[]'::jsonb, job_title = NULL, account_id = NULL, next_call_at = NULL, consent_source = NULL, anonymised_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND anonymised_at IS NULL`, [companyId, ids]);
  await q(`UPDATE call_logs SET notes = '' WHERE company_id = $1 AND lead_id = ANY($2::uuid[])`, [companyId, ids]);
  await q(`UPDATE messages SET body = '', subject = NULL, to_address = NULL WHERE company_id = $1 AND lead_id = ANY($2::uuid[])`, [companyId, ids]);
  await q(`UPDATE site_visits SET notes = '', pickup_address = NULL WHERE company_id = $1 AND lead_id = ANY($2::uuid[])`, [companyId, ids]);
  await q(`DELETE FROM tasks WHERE company_id = $1 AND lead_id = ANY($2::uuid[])`, [companyId, ids]);
  await q(`DELETE FROM enrollments WHERE company_id = $1 AND lead_id = ANY($2::uuid[])`, [companyId, ids]);
  return rowCount;
}

// Lost and wrong-number leads untouched for N months, with no deal or booking.
export async function retentionDue(company, limit = 500) {
  const p = privacyOf(company.privacy);
  const stages = namesOfType(setupOf(company).stages, 'lost', 'invalid');
  if (p.retentionAction === 'off' || !stages.length) return { ids: [], p };
  const { rows } = await query(
    `SELECT l.id FROM leads l
      WHERE l.company_id = $1 AND l.anonymised_at IS NULL AND l.status = ANY($2::text[])
        AND l.updated_at < now() - make_interval(months => $3)
        AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.lead_id = l.id)
        AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.lead_id = l.id)
        AND NOT EXISTS (SELECT 1 FROM call_logs k WHERE k.lead_id = l.id AND k.created_at > now() - make_interval(months => $3))
      ORDER BY l.updated_at LIMIT $4`, [company.id, stages, p.retentionMonths, limit]);
  return { ids: rows.map(r => r.id), p };
}

export async function applyRetention(company, actor) {
  const { ids, p } = await retentionDue(company);
  if (!ids.length) return 0;
  let n;
  if (p.retentionAction === 'delete') {
    n = await transaction(async q => {
      await q('UPDATE property_shares SET lead_id = NULL WHERE lead_id = ANY($1::uuid[])', [ids]);
      return (await q('DELETE FROM leads WHERE company_id = $1 AND id = ANY($2::uuid[])', [company.id, ids])).rowCount;
    });
  } else n = await transaction(q => anonymise(company.id, ids, q));
  audit(actor, 'privacy.retention', `${n} old lost lead${n === 1 ? '' : 's'} ${p.retentionAction === 'delete' ? 'deleted' : 'had personal details removed'} (no activity for ${p.retentionMonths} months)`);
  return n;
}

// Once a day per company, from the scheduler.
export async function processRetention() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const { rows } = await query(
    `SELECT id, industry, stages, fields, privacy FROM companies
      WHERE privacy->>'retentionAction' IN ('anonymise', 'delete') AND COALESCE(privacy->>'retentionRanOn', '') <> $1 LIMIT 50`, [today]);
  let done = 0;
  for (const c of rows) {
    await query(`UPDATE companies SET privacy = privacy || jsonb_build_object('retentionRanOn', $2::text) WHERE id = $1`, [c.id, today]);
    try { done += await applyRetention(c, { companyId: c.id, id: null, name: 'TAG CRM (automatic)' }); } catch (e) { console.error('retention', e); }
  }
  return done;
}
