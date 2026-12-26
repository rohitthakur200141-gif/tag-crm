import 'server-only';
import { query } from './db';
import { namesOfType, setupOf } from './industries';

// Response-time alerts. A new lead that nobody has called within the company's limit alerts the manager of
// the assignee's team and every owner and admin, once. Only leads from the last day count, so switching the
// alert on doesn't flood anyone with old leads.
export async function processSla(limit = 200) {
  const { rows: companies } = await query(`SELECT id, industry, stages, sla_minutes AS minutes FROM companies WHERE sla_minutes IS NOT NULL AND blocked_at IS NULL`);
  let alerted = 0;
  for (const c of companies) {
    const fresh = namesOfType(setupOf(c).stages, 'new');
    const { rows: leads } = await query(
      `UPDATE leads l SET sla_alerted_at = now()
        WHERE l.id IN (SELECT x.id FROM leads x
                        WHERE x.company_id = $1 AND x.sla_alerted_at IS NULL AND x.status = ANY($3::text[])
                          AND x.created_at < now() - make_interval(mins => $2::int) AND x.created_at > now() - interval '1 day'
                          AND NOT EXISTS (SELECT 1 FROM call_logs cl WHERE cl.lead_id = x.id)
                        ORDER BY x.created_at LIMIT $4 FOR UPDATE SKIP LOCKED)
        RETURNING l.id, l.name, l.assigned_to AS "assignedTo", l.created_at AS "createdAt",
                  (SELECT u.name FROM users u WHERE u.id = l.assigned_to) AS "assignedName",
                  (SELECT t.manager_id FROM users u JOIN teams t ON t.id = u.team_id WHERE u.id = l.assigned_to) AS "managerId"`,
      [c.id, c.minutes, fresh, limit]);
    if (!leads.length) continue;
    const { rows: admins } = await query(`SELECT id FROM users WHERE company_id = $1 AND active AND role IN ('owner', 'admin')`, [c.id]);
    for (const l of leads) {
      const to = new Set(admins.map(a => a.id));
      if (l.managerId) to.add(l.managerId);
      const mins = Math.round((Date.now() - new Date(l.createdAt).getTime()) / 6e4);
      const text = `New lead ${l.name} not called for ${mins} min${l.assignedName ? ` (${l.assignedName})` : ' (unassigned)'}`;
      for (const userId of to) {
        await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())', [c.id, userId, l.id, text.slice(0, 300)]);
      }
      alerted++;
    }
  }
  return alerted;
}
