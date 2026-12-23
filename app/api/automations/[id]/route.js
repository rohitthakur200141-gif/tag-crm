import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanAutomation } from '@/lib/automations';
import { isId } from '@/lib/sales';

async function find(user, id) {
  if (!isId(id)) return null;
  const { rows: [a] } = await query('SELECT id, name, trigger, actions, enabled FROM automations WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return a ?? null;
}

// PATCH { name?, enabled?, trigger?, actions? }
export const PATCH = route(async ({ request, user, params }) => {
  const old = await find(user, params.id);
  if (!old) return fail('Automation not found.', 404);
  const body = await readBody(request) ?? {};
  const name = body.name !== undefined ? text(body.name, 80) : old.name;
  if (!name) return fail('Give the automation a name.');
  let { trigger, actions } = old;
  if (body.trigger !== undefined || body.actions !== undefined) {
    const r = await cleanAutomation(user, { trigger: body.trigger ?? old.trigger, actions: body.actions ?? old.actions });
    if (r.error) return fail(r.error);
    ({ trigger, actions } = r);
  }
  const enabled = body.enabled !== undefined ? Boolean(body.enabled) : old.enabled;
  await query('UPDATE automations SET name = $3, trigger = $4::jsonb, actions = $5::jsonb, enabled = $6 WHERE id = $1 AND company_id = $2',
    [old.id, user.companyId, name, JSON.stringify(trigger), JSON.stringify(actions), enabled]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'automation' });

export const DELETE = route(async ({ user, params }) => {
  const old = await find(user, params.id);
  if (!old) return fail('Automation not found.', 404);
  await query('DELETE FROM automations WHERE id = $1 AND company_id = $2', [old.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });
