import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { dealFor, scheduleFor, validDay } from '@/lib/after-sale';

// GET: the deal's collection schedule and every payment received.
export const GET = route(async ({ user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id);
  if (error) return fail(error, status);
  return json(await scheduleFor(user, deal.id));
}, { anyPlan: true });

// POST { name, dueDate, amount } adds one instalment, or
// POST { split: { total, count, firstDate, everyMonths } } adds a plan of equal monthly (or every N months) instalments.
export const POST = route(async ({ request, user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id, { edit: true });
  if (error) return fail(error, status);
  const body = await readBody(request) ?? {};
  const rows = [];
  if (body.split) {
    const { total, count, firstDate, everyMonths = 1 } = body.split;
    const n = Math.round(Number(count)), every = Math.round(Number(everyMonths)), sum = Number(total);
    if (!(sum > 0)) return fail('Enter the total to collect.');
    if (!(n >= 1 && n <= 120)) return fail('Choose between 1 and 120 instalments.');
    if (!(every >= 1 && every <= 12)) return fail('Choose how many months apart.');
    if (!validDay(firstDate)) return fail('Choose the first due date.');
    const each = Math.floor((sum / n) * 100) / 100;
    for (let i = 0; i < n; i++) {
      const d = new Date(firstDate + 'T00:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + i * every);
      const amount = i === n - 1 ? Math.round((sum - each * (n - 1)) * 100) / 100 : each;
      rows.push({ name: `Instalment ${i + 1} of ${n}`, dueDate: d.toISOString().slice(0, 10), amount });
    }
  } else {
    const name = text(body.name, 80), amount = Number(body.amount);
    if (!name) return fail('Name the instalment, e.g. Booking amount.');
    if (!validDay(body.dueDate)) return fail('Choose the due date.');
    if (!(amount > 0) || amount > 1e11) return fail('Enter the amount.');
    rows.push({ name, dueDate: body.dueDate, amount: Math.round(amount * 100) / 100 });
  }
  for (const r of rows) await query('INSERT INTO instalments (company_id, deal_id, name, due_date, amount) VALUES ($1, $2, $3, $4, $5)', [user.companyId, deal.id, r.name, r.dueDate, r.amount]);
  return json(await scheduleFor(user, deal.id), 201);
}, { requires: 'active' });
