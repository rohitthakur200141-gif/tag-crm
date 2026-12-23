import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanSteps } from '@/lib/automations';
import { findTemplate } from '@/lib/messaging';

// Everyone can list drips (to start one from a lead); admins make them.
export const GET = route(async ({ user }) => {
  if (!user.access.features.automation) return json({ sequences: [] }); // the add-on is off: nothing to start
  const { rows } = await query('SELECT id, name, enabled, steps FROM sequences WHERE company_id = $1 ORDER BY lower(name)', [user.companyId]);
  return json({ sequences: rows });
}, { anyPlan: true });

// POST { name, steps: [{ day, templateId }], stopOnReply?, stopOnStage? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const name = text(body.name, 80);
  if (!name) return fail('Give the sequence a name.');
  const { steps, error } = cleanSteps(body.steps);
  if (error) return fail(error);
  for (const s of steps) if (!(await findTemplate(user.companyId, s.templateId))) return fail('Choose a template for every message.');
  const { rows: [s] } = await query(
    `INSERT INTO sequences (company_id, name, steps, stop_on_reply, stop_on_stage) VALUES ($1, $2, $3::jsonb, $4, $5) RETURNING id`,
    [user.companyId, name, JSON.stringify(steps), body.stopOnReply !== false, body.stopOnStage !== false]);
  return json({ id: s.id }, 201);
}, { auth: 'admin', requires: 'automation' });
