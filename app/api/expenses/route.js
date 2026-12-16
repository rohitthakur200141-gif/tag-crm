import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { parseMoney } from '@/lib/deals';
import { teamMember } from '@/lib/leads';
import { EXPENSE_CATEGORIES } from '@/lib/expense-categories';

// POST { category, amount, spentOn: 'YYYY-MM-DD', note?, userId? }
// Admins record money spent for anyone, or for the whole company (userId null).
// Everyone else records only their own.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const category = EXPENSE_CATEGORIES.includes(body.category) ? body.category : null;
  if (!category) return fail('Choose what the money was spent on.');
  const amount = parseMoney(body.amount);
  if (!amount) return fail('Enter the amount in rupees, like 15000 or 1.5 lakh.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.spentOn ?? '') || Number.isNaN(new Date(body.spentOn).getTime())) return fail('Choose the date it was spent.');
  let userId = user.id;
  if (isAdmin(user)) {
    if (body.userId === null || body.userId === '') userId = null;
    else if (body.userId !== undefined) {
      if (!(await teamMember(user, body.userId))) return fail('That team member was not found.');
      userId = body.userId;
    }
  } else if (body.userId !== undefined && body.userId !== user.id) {
    return fail('You can only add your own expenses.', 403);
  }
  const { rows: [e] } = await query(
    `INSERT INTO expenses (company_id, user_id, category, amount, spent_on, note, created_by)
     VALUES ($1, $2, $3, $4, $5::date, $6, $7) RETURNING id`,
    [user.companyId, userId, category, amount, body.spentOn, text(body.note, 200), user.id]);
  return json({ id: e.id }, 201);
}, { requires: 'active' });
