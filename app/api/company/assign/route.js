import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { ASSIGN_MODES } from '@/lib/assign';
import { PLAN_NAMES } from '@/lib/plans';

// GET / PUT { mode: 'owner' | 'round_robin', pool: [userId], rules: [{ field, value, userId }] }
export const GET = route(async ({ user }) => {
  const { rows: [c] } = await query('SELECT assign_mode AS mode, assign_pool AS pool, assign_rules AS rules FROM companies WHERE id = $1', [user.companyId]);
  return json(c);
}, { auth: 'admin', anyPlan: true });

export const PUT = route(async ({ request, user }) => {
  const b = await readBody(request) ?? {};
  if (!ASSIGN_MODES.includes(b.mode)) return fail('Choose how to share out new leads.');
  const { rows } = await query('SELECT id FROM users WHERE company_id = $1', [user.companyId]);
  const ids = new Set(rows.map(r => r.id));
  const pool = [...new Set((Array.isArray(b.pool) ? b.pool : []).filter(id => ids.has(id)))];
  if (b.mode === 'round_robin' && !pool.length) return fail('Pick at least one person to share leads with.');
  const rules = [];
  for (const r of (Array.isArray(b.rules) ? b.rules : []).slice(0, 30)) {
    const value = text(r?.value, 80), field = text(r?.field, 60);
    if (!value && !r?.userId) continue;
    if (!value || !field) return fail('Each rule needs something to look for.');
    if (!ids.has(r.userId)) return fail('Each rule needs a person.');
    rules.push({ field, value, userId: r.userId });
  }
  if ((b.mode === 'round_robin' || rules.length) && !user.access.features.team) return fail(`Sharing leads among a team is part of the ${PLAN_NAMES.team} plan.`, 402);
  await query('UPDATE companies SET assign_mode = $2, assign_pool = $3::jsonb, assign_rules = $4::jsonb WHERE id = $1', [user.companyId, b.mode, JSON.stringify(pool), JSON.stringify(rules)]);
  return json({ mode: b.mode, pool, rules });
}, { auth: 'admin', anyPlan: true });
