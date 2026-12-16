import { query } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { route, json } from '@/lib/api';
import { todayIn } from '@/lib/after-sale';

// GET: money to collect and renewals coming up, across the deals you can see.
// Instalments not fully paid that are overdue or due in the next 30 days; renewals of won deals in the next 60 days (or missed).
export const GET = route(async ({ user }) => {
  const args = [user.companyId, seesAll(user), visibleIds(user)];
  const visible = `d.company_id = $1 AND ($2 OR d.owner_id = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))`;
  const [dues, renewals, month] = await Promise.all([
    query(`SELECT i.id, i.name, to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", i.amount::float8 AS amount, d.id AS "dealId", d.title, o.name AS "ownerName", l.name AS "leadName",
                  (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments_in p WHERE p.instalment_id = i.id) AS paid
             FROM instalments i JOIN deals d ON d.id = i.deal_id LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN users o ON o.id = d.owner_id
            WHERE ${visible} AND i.due_date <= CURRENT_DATE + 30
              AND i.amount > (SELECT COALESCE(sum(p.amount), 0) FROM payments_in p WHERE p.instalment_id = i.id)
            ORDER BY i.due_date LIMIT 500`, args),
    query(`SELECT d.id AS "dealId", d.title, d.value::float8 AS value, to_char(d.renewal_date, 'YYYY-MM-DD') AS "renewalDate", o.name AS "ownerName", l.name AS "leadName"
             FROM deals d LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN users o ON o.id = d.owner_id
            WHERE ${visible} AND d.status = 'won' AND d.renewal_date IS NOT NULL AND d.renewal_date <= CURRENT_DATE + 60 AND d.renewal_date >= CURRENT_DATE - 30
            ORDER BY d.renewal_date LIMIT 500`, args),
    query(`SELECT COALESCE(sum(p.amount), 0)::float8 AS received FROM payments_in p JOIN deals d ON d.id = p.deal_id LEFT JOIN leads l ON l.id = d.lead_id
            WHERE ${visible} AND date_trunc('month', p.paid_on) = date_trunc('month', CURRENT_DATE)`, args),
  ]);
  const today = todayIn(user.timeZone);
  const list = dues.rows.map(i => ({ ...i, due: i.amount - i.paid, overdue: i.dueDate < today }));
  return json({
    dues: list, renewals: renewals.rows.map(r => ({ ...r, missed: r.renewalDate < today })),
    totals: { overdue: list.filter(i => i.overdue).reduce((a, i) => a + i.due, 0), upcoming: list.filter(i => !i.overdue).reduce((a, i) => a + i.due, 0), receivedThisMonth: month.rows[0].received },
  });
}, { anyPlan: true });
