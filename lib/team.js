import 'server-only';
import { query, transaction } from './db';
import { CLOSED_TYPES, namesOfType, setupOf } from './industries';
import { isId } from './sales';

// A teammate in the signed-in user's company, or null.
export async function member(user, id) {
  if (!isId(id)) return null;
  const { rows: [m] } = await query(
    'SELECT id, name, role, team_id AS "teamId", active, permissions, daily_call_target AS "dailyCallTarget" FROM users WHERE id = $1 AND company_id = $2',
    [id, user.companyId]);
  return m ?? null;
}

// Moves someone's open work to another person: open leads (and their callbacks), open deals and open tasks.
// Closed leads and won/lost deals stay with them, so history and reports stay true.
export async function reassignWork(user, fromId, toId, { leads = true, deals = true, tasks = true } = {}) {
  const closed = namesOfType(setupOf(user).stages, ...CLOSED_TYPES);
  return transaction(async q => {
    const out = { leads: 0, deals: 0, tasks: 0 };
    if (leads) out.leads = (await q(`UPDATE leads SET assigned_to = $3, updated_at = now() WHERE company_id = $1 AND assigned_to = $2 AND NOT (status = ANY($4::text[]))`,
      [user.companyId, fromId, toId, closed])).rowCount ?? 0;
    if (deals) out.deals = (await q(`UPDATE deals SET owner_id = $3, updated_at = now() WHERE company_id = $1 AND owner_id = $2 AND status = 'open'`,
      [user.companyId, fromId, toId])).rowCount ?? 0;
    if (tasks) out.tasks = (await q(`UPDATE tasks SET user_id = $3 WHERE company_id = $1 AND user_id = $2 AND done_at IS NULL`,
      [user.companyId, fromId, toId])).rowCount ?? 0;
    // Round robin stops giving them new leads.
    await q(`UPDATE companies SET assign_pool = COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(assign_pool) x WHERE x #>> '{}' <> $2), '[]'::jsonb) WHERE id = $1`,
      [user.companyId, fromId]);
    return out;
  });
}

// A manager for a team: an active manager or admin in the company. Returns { id } or { error }.
export async function checkManager(user, id) {
  if (id === null || id === undefined || id === '') return { id: null };
  if (!isId(id)) return { error: 'Choose a manager.' };
  const { rows: [m] } = await query(`SELECT id, role, active FROM users WHERE id = $1 AND company_id = $2`, [id, user.companyId]);
  if (!m || !m.active) return { error: 'Choose an active teammate as manager.' };
  if (m.role === 'agent') return { error: 'Make them a Manager (or Admin) first, then choose them here.' };
  return { id: m.id };
}

