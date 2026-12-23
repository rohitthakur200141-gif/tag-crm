import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanSteps } from '@/lib/automations';
import { findTemplate } from '@/lib/messaging';
import { isId } from '@/lib/sales';

async function find(user, id) {
  if (!isId(id)) return null;
  const { rows: [s] } = await query('SELECT id, name, steps, enabled, stop_on_reply AS "stopOnReply", stop_on_stage AS "stopOnStage" FROM sequences WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return s ?? null;
}

// PATCH { name?, enabled?, steps?, stopOnReply?, stopOnStage? }. Switching off stops nothing; running drips wait, then stop.
export const PATCH = route(async ({ request, user, params }) => {
  const old = await find(user, params.id);
  if (!old) return fail('Sequence not found.', 404);
  const body = await readBody(request) ?? {};
  const name = body.name !== undefined ? text(body.name, 80) : old.name;
  if (!name) return fail('Give the sequence a name.');
  let steps = old.steps;
  if (body.steps !== undefined) {
    const r = cleanSteps(body.steps);
    if (r.error) return fail(r.error);
    for (const s of r.steps) if (!(await findTemplate(user.companyId, s.templateId))) return fail('Choose a template for every message.');
    steps = r.steps;
  }
  const flag = (k, d) => (body[k] !== undefined ? Boolean(body[k]) : d);
  await query('UPDATE sequences SET name = $3, steps = $4::jsonb, enabled = $5, stop_on_reply = $6, stop_on_stage = $7 WHERE id = $1 AND company_id = $2',
    [old.id, user.companyId, name, JSON.stringify(steps), flag('enabled', old.enabled), flag('stopOnReply', old.stopOnReply), flag('stopOnStage', old.stopOnStage)]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'automation' });

export const DELETE = route(async ({ user, params }) => {
  const old = await find(user, params.id);
  if (!old) return fail('Sequence not found.', 404);
  await query('DELETE FROM sequences WHERE id = $1 AND company_id = $2', [old.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });
