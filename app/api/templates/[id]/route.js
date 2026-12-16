import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findTemplate } from '@/lib/messaging';
import { readTemplate } from '@/lib/templates';

export const PATCH = route(async ({ request, user, params }) => {
  const old = await findTemplate(user.companyId, params.id);
  if (!old) return fail('Template not found.', 404);
  const { values: v, error } = readTemplate({ ...old, params: undefined, ...(await readBody(request) ?? {}), channel: old.channel }, { creating: true });
  if (error) return fail(error);
  await query(
    `UPDATE templates SET name = $3, subject = $4, body = $5, wa_name = $6, wa_language = $7, params = $8::jsonb, dlt_id = $9, updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [old.id, user.companyId, v.name, v.subject, v.body, v.waName, v.waLanguage, JSON.stringify(v.params), v.dltId]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });

// Automations and drips that use it will report "Template was deleted" until they are changed.
export const DELETE = route(async ({ user, params }) => {
  const old = await findTemplate(user.companyId, params.id);
  if (!old) return fail('Template not found.', 404);
  await query('DELETE FROM templates WHERE id = $1 AND company_id = $2', [old.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', requires: 'active' });
