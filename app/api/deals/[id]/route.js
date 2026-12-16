import { query, transaction } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { findDeal, mayEdit, readDeal } from '@/lib/sales';
import { maskLeads } from '@/lib/leads';
import { audit } from '@/lib/audit';
import { dealSetupOf } from '@/lib/deals';
import { fireWebhooks } from '@/lib/webhooks';
import { fireAutomations } from '@/lib/automations';
import { CLOSED_TYPES, firstOfType, setupOf, typeOf } from '@/lib/industries';

export const GET = route(async ({ user, params }) => {
  const deal = await findDeal(user, params.id);
  return deal ? json({ deal: maskLeads(user, [deal], 'leadPhone')[0] }) : fail('Deal not found.', 404);
}, { anyPlan: true });

// PATCH: any of title, value, cost, stage, expectedClose, leadId, accountId/accountName, ownerId,
// and status: 'won' | 'lost' (with lostReason, lostNote) | 'open' (reopen).
export const PATCH = route(async ({ request, user, params }) => {
  const deal = await findDeal(user, params.id);
  if (!deal) return fail('Deal not found.', 404);
  if (!mayEdit(user, deal)) return fail(`This deal belongs to ${deal.ownerName ?? 'someone else'}. You don’t have permission to change other people’s deals.`, 403);
  const body = await readBody(request) ?? {};
  const { values: v, error } = await readDeal(user, body, { current: deal });
  if (error) return fail(error);

  let status = deal.status, reason = deal.lostReason, note = deal.lostNote, closing = false;
  if (body.status !== undefined && body.status !== deal.status) {
    if (!['open', 'won', 'lost'].includes(body.status)) return fail('Unknown deal status.');
    status = body.status;
    closing = status !== 'open';
    if (status === 'lost') {
      reason = text(body.lostReason, 50);
      if (!reason) return fail('Choose why the deal was lost.');
      if (!dealSetupOf(user).reasons.includes(reason)) return fail('Choose one of the reasons.');
      note = text(body.lostNote, 500) || null;
    } else { reason = null; note = null; }
  } else if (status === 'lost' && body.lostReason !== undefined) {
    reason = text(body.lostReason, 50) || reason;
    note = body.lostNote !== undefined ? text(body.lostNote, 500) || null : note;
  }
  // Moving a closed deal back onto the board reopens it.
  if (v.stage && body.status === undefined && deal.status !== 'open') { status = 'open'; reason = null; note = null; }

  const has = k => v[k] !== undefined;
  let leadMoved = null;
  await transaction(async q => {
    await q(
      `UPDATE deals SET title = COALESCE($3, title), value = COALESCE($4, value), stage = COALESCE($5, stage),
                        expected_close = CASE WHEN $6 THEN $7::date ELSE expected_close END,
                        lead_id = CASE WHEN $8 THEN $9::uuid ELSE lead_id END,
                        account_id = CASE WHEN $10 THEN $11::uuid ELSE account_id END,
                        owner_id = CASE WHEN $12 THEN $13::uuid ELSE owner_id END,
                        status = $14, lost_reason = $15, lost_note = $16,
                        closed_at = CASE WHEN $14 = 'open' THEN NULL WHEN $17 THEN now() ELSE closed_at END,
                        cost = COALESCE($18, cost),
                        renewal_date = CASE WHEN $19 THEN $20::date ELSE renewal_date END,
                        renewal_alerts = CASE WHEN $19 THEN '{}' ELSE renewal_alerts END, updated_at = now()
        WHERE id = $1 AND company_id = $2`,
      [deal.id, user.companyId, v.title ?? null, v.value ?? null, v.stage ?? null, has('expectedClose'), v.expectedClose ?? null,
        has('leadId'), v.leadId ?? null, has('accountId'), v.accountId ?? null, has('ownerId'), v.ownerId ?? null,
        status, reason, note, closing, v.cost ?? null, has('renewalDate'), v.renewalDate ?? null]);
    const linkLead = has('leadId') ? v.leadId : deal.leadId, linkAccount = has('accountId') ? v.accountId : deal.accountId;
    if (linkLead && linkAccount) await q('UPDATE leads SET account_id = $3 WHERE id = $1 AND company_id = $2 AND account_id IS NULL', [linkLead, user.companyId, linkAccount]);
    // Winning a deal moves its lead to the company's "won" stage, so it drops to the bottom of the call queue.
    const leadId = has('leadId') ? v.leadId : deal.leadId;
    if (closing && status === 'won' && leadId) {
      const { stages } = setupOf(user);
      const won = firstOfType(stages, 'won');
      const { rows: [lead] } = await q('SELECT status FROM leads WHERE id = $1 AND company_id = $2', [leadId, user.companyId]);
      if (won && lead && !CLOSED_TYPES.includes(typeOf(stages, lead.status))) {
        await q('UPDATE leads SET status = $3, next_call_at = NULL, updated_at = now() WHERE id = $1 AND company_id = $2', [leadId, user.companyId, won]);
        leadMoved = won;
      }
    }
  });
  const saved = await findDeal(user, deal.id);
  if (closing && saved.leadId) fireAutomations(user.companyId, status === 'won' ? 'deal_won' : 'deal_lost', { leadId: saved.leadId, data: { dealId: saved.id } });
  if (leadMoved && saved.leadId) fireAutomations(user.companyId, 'stage_changed', { leadId: saved.leadId, data: { to: leadMoved } });
  if (closing) fireWebhooks(user.companyId, status === 'won' ? 'deal.won' : 'deal.lost', {
    id: saved.id, title: saved.title, value: saved.value, lostReason: saved.lostReason, lostNote: saved.lostNote,
    lead: saved.leadId ? { id: saved.leadId, name: saved.leadName, phone: saved.leadPhone } : null, account: saved.accountName, owner: saved.ownerName, by: user.name });
  return json({ deal: maskLeads(user, [saved], 'leadPhone')[0], leadMoved });
}, { requires: 'active' });

// The deal's owner can delete it; anyone else who can see it needs the "can delete" switch.
export const DELETE = route(async ({ user, params }) => {
  const deal = await findDeal(user, params.id);
  if (!deal) return fail('Deal not found.', 404);
  if (deal.ownerId !== user.id && !user.perms.delete) return fail('You don’t have permission to delete other people’s deals.', 403);
  // Its booked units go back on sale.
  await query(`UPDATE units SET status = 'available', updated_at = now() WHERE id IN (SELECT unit_id FROM bookings WHERE deal_id = $1 AND status = 'active') AND status IN ('booked', 'sold')`, [deal.id]);
  await query('DELETE FROM deals WHERE id = $1 AND company_id = $2', [deal.id, user.companyId]);
  audit(user, 'deal.delete', `${deal.title} (₹${Number(deal.value).toLocaleString('en-IN')})`, deal.id);
  return json({ ok: true });
}, { requires: 'active' });
