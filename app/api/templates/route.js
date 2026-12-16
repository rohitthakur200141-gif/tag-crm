import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { readTemplate, TEMPLATE_COLUMNS } from '@/lib/templates';

// GET: every template (everyone can use them). POST: admins add one.
export const GET = route(async ({ user }) => {
  const { rows } = await query(`SELECT ${TEMPLATE_COLUMNS} FROM templates t WHERE t.company_id = $1 ORDER BY t.channel, lower(t.name)`, [user.companyId]);
  return json({ templates: rows });
}, { anyPlan: true });

export const POST = route(async ({ request, user }) => {
  const { values: v, error } = readTemplate(await readBody(request) ?? {}, { creating: true });
  if (error) return fail(error);
  const { rows: [t] } = await query(
    `INSERT INTO templates (company_id, channel, name, subject, body, wa_name, wa_language, params, dlt_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10) RETURNING id`,
    [user.companyId, v.channel, v.name, v.subject, v.body, v.waName, v.waLanguage, JSON.stringify(v.params), v.dltId, user.id]);
  return json({ id: t.id }, 201);
}, { auth: 'admin', requires: 'active' });
