import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanAutomation } from '@/lib/automations';
import { everyMinute } from '@/lib/scheduler';

// GET: rules, drip sequences and what ran recently. Admins only.
export const GET = route(async ({ user }) => {
  const [rules, sequences, runs] = await Promise.all([
    query(`SELECT id, name, enabled, trigger, actions, runs, last_run_at AS "lastRunAt" FROM automations WHERE company_id = $1 ORDER BY created_at`, [user.companyId]),
    query(`SELECT s.id, s.name, s.enabled, s.steps, s.stop_on_reply AS "stopOnReply", s.stop_on_stage AS "stopOnStage",
                  (SELECT count(*)::int FROM enrollments e WHERE e.sequence_id = s.id AND e.status = 'active') AS active,
                  (SELECT count(*)::int FROM enrollments e WHERE e.sequence_id = s.id) AS total
             FROM sequences s WHERE s.company_id = $1 ORDER BY s.created_at`, [user.companyId]),
    query(`SELECT r.id, r.ok, r.detail, r.created_at AS "createdAt", r.automation_id AS "automationId", r.sequence_id AS "sequenceId",
                  a.name AS "ruleName", r.lead_id AS "leadId", l.name AS "leadName"
             FROM automation_runs r LEFT JOIN automations a ON a.id = r.automation_id LEFT JOIN leads l ON l.id = r.lead_id
            WHERE r.company_id = $1 ORDER BY r.created_at DESC LIMIT 60`, [user.companyId]),
  ]);
  return json({ rules: rules.rows, sequences: sequences.rows, runs: runs.rows, scheduler: everyMinute() ? 'cron' : 'on-request' });
}, { auth: 'admin', anyPlan: true });

// POST { name, trigger, actions }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const name = text(body.name, 80);
  if (!name) return fail('Give the automation a name.');
  const r = await cleanAutomation(user, body);
  if (r.error) return fail(r.error);
  const { rows: [a] } = await query(
    `INSERT INTO automations (company_id, name, trigger, actions, created_by) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5) RETURNING id`,
    [user.companyId, name, JSON.stringify(r.trigger), JSON.stringify(r.actions), user.id]);
  return json({ id: a.id }, 201);
}, { auth: 'admin', requires: 'automation' });
