import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { DEAL_COLUMNS, DEAL_FROM, DEAL_VISIBLE, findDeal, readDeal, visibleArgs, isId } from '@/lib/sales';
import { maskLeads } from '@/lib/leads';
import { dealSetupOf } from '@/lib/deals';

// GET: open deals plus deals closed in the last 120 days (?leadId= or ?accountId= for just those, closed or not).
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const leadId = sp.get('leadId'), accountId = sp.get('accountId');
  if ((leadId && !isId(leadId)) || (accountId && !isId(accountId))) return fail('Not found.', 404);
  const { rows } = await query(
    `SELECT ${DEAL_COLUMNS} FROM ${DEAL_FROM}
      WHERE ${DEAL_VISIBLE}
        AND ($4::uuid IS NULL OR d.lead_id = $4) AND ($5::uuid IS NULL OR d.account_id = $5)
        AND ($4::uuid IS NOT NULL OR $5::uuid IS NOT NULL OR d.status = 'open' OR d.closed_at > now() - interval '120 days')
      ORDER BY d.status = 'open' DESC, d.expected_close NULLS LAST, d.created_at DESC
      LIMIT 2000`,
    [...visibleArgs(user), leadId || null, accountId || null]);
  return json({ deals: maskLeads(user, rows, 'leadPhone'), setup: dealSetupOf(user) });
}, { anyPlan: true });

// POST { title, value, cost?, stage?, leadId?, accountId? | accountName?, ownerId?, expectedClose? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const { values: v, error } = await readDeal(user, body, { creating: true });
  if (error) return fail(error);
  // A deal on a lead goes to whoever works that lead, unless an owner was chosen. Its account comes from the lead.
  const owner = v.ownerId !== undefined ? v.ownerId : v.lead?.assignedTo ?? user.id;
  const account = v.accountId !== undefined ? v.accountId : v.lead?.accountId ?? null;
  const { rows: [{ id }] } = await query(
    `INSERT INTO deals (company_id, title, value, stage, lead_id, account_id, owner_id, expected_close, cost)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [user.companyId, v.title, v.value, v.stage, v.leadId ?? null, account, owner, v.expectedClose ?? null, v.cost ?? 0]);
  // The lead works at that account too, if it wasn't linked to one yet.
  if (v.leadId && account) await query('UPDATE leads SET account_id = $3 WHERE id = $1 AND company_id = $2 AND account_id IS NULL', [v.leadId, user.companyId, account]);
  return json({ deal: maskLeads(user, [await findDeal(user, id)], 'leadPhone')[0] });
}, { requires: 'active' });
