import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { maskLeads } from '@/lib/leads';
import { LEAD_COLUMNS } from '@/lib/leads';
import { route, json } from '@/lib/api';
import { scoreLead } from '@/lib/ai';
import { setupOf } from '@/lib/industries';

// GET /api/leads?view=queue|due&scope=mine|all
// Callers get their own leads; managers their teams'; owners and admins everyone's. scope=mine: only your own.
export const GET = route(async ({ request, user }) => {
  const params = new URL(request.url).searchParams;
  const due = params.get('view') === 'due';
  const mine = params.get('scope') === 'mine';
  const everyone = seesAll(user) && !mine;
  const ids = mine ? [user.id] : visibleIds(user);
  const { rows } = await query(
    `SELECT ${LEAD_COLUMNS},
        (SELECT count(*)::int FROM call_logs c WHERE c.lead_id = l.id) AS calls,
        (SELECT max(c.created_at) FROM call_logs c WHERE c.lead_id = l.id) AS "lastCallAt"
       FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.company_id = $1 AND ($2 OR l.assigned_to = ANY($3::uuid[])) AND l.anonymised_at IS NULL
        ${due ? 'AND l.next_call_at IS NOT NULL AND l.next_call_at <= now()' : ''}
      ORDER BY ${due ? 'l.next_call_at, l.seq' : 'l.seq'}
      LIMIT 5000`,
    [user.companyId, everyone, ids],
  );
  const now = Date.now();
  const setup = setupOf(user);
  for (const lead of rows) Object.assign(lead, { ai: scoreLead(lead, now, setup) });
  return json({ leads: maskLeads(user, rows) });
});
