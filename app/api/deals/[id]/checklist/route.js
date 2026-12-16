import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { checklistItems as listOf, dealFor } from '@/lib/after-sale';
import { checklistFor } from '@/lib/invoicing';

export const GET = route(async ({ user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id);
  if (error) return fail(error, status);
  return json({ items: await listOf(user.companyId, deal.id), suggested: checklistFor(user.industry) });
}, { anyPlan: true });

// POST { text } adds one step; POST { template: true } adds the standard steps for this industry.
export const POST = route(async ({ request, user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id, { edit: true });
  if (error) return fail(error, status);
  const body = await readBody(request) ?? {};
  const steps = body.template ? checklistFor(user.industry) : [text(body.text, 200)].filter(Boolean);
  if (!steps.length) return fail('Write the step.');
  const { rows: [{ n }] } = await query('SELECT COALESCE(max(position), 0)::int AS n FROM deal_tasks WHERE deal_id = $1', [deal.id]);
  for (const [i, s] of steps.entries()) await query('INSERT INTO deal_tasks (company_id, deal_id, text, position) VALUES ($1, $2, $3, $4)', [user.companyId, deal.id, s, n + i + 1]);
  return json({ items: await listOf(user.companyId, deal.id) }, 201);
}, { requires: 'active' });
