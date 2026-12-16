import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail } from '@/lib/api';
import { isId } from '@/lib/sales';

// Admins delete any expense; others only ones they added for themselves.
export const DELETE = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Expense not found.', 404);
  const { rows: [e] } = await query('SELECT user_id AS "userId", created_by AS "createdBy" FROM expenses WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!e || (!isAdmin(user) && e.userId !== user.id)) return fail('Expense not found.', 404);
  if (!isAdmin(user) && e.createdBy !== user.id) return fail('Only an admin can delete this expense.', 403);
  await query('DELETE FROM expenses WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  return json({ ok: true });
}, { requires: 'active' });
