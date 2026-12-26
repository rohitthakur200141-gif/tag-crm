import { query } from '@/lib/db';
import { isAdmin, leadsOthers, seesAll, visibleIds } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { assignable, cleanSource, cleanTags } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';
import { setupOf, stageNames } from '@/lib/industries';
import { fireAutomations } from '@/lib/automations';
import { PLAN_NAMES } from '@/lib/plans';

const UUID = /^[0-9a-f-]{36}$/i;
const MAX = 5000;

// POST { ids: [...], action, value }
//   status (value: a status) · addTag / removeTag (value: tag) · source (value: text or '')
//   assign (value: user id or null; admins on the Team plan) · delete (admins)
// Only leads the user can open are changed. Returns how many changed.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter(id => UUID.test(String(id))))] : [];
  if (!ids.length) return fail('Select at least one lead.');
  if (ids.length > MAX) return fail(`You can change up to ${MAX} leads at a time.`);
  const admin = isAdmin(user);
  const base = [ids, user.companyId, seesAll(user), visibleIds(user)];
  const where = 'id = ANY($1::uuid[]) AND company_id = $2 AND ($3 OR assigned_to = ANY($4::uuid[]))';
  const { action, value } = body;
  let result;

  switch (action) {
    case 'status':
      if (!stageNames(setupOf(user).stages).includes(value)) return fail('Choose a stage.');
      {
        const { rows: moving } = await query(`SELECT id, status FROM leads WHERE ${where} AND status <> $5`, [...base, value]);
        result = await query(`UPDATE leads SET status = $5, updated_at = now() WHERE ${where}`, [...base, value]);
        for (const l of moving) fireAutomations(user.companyId, 'stage_changed', { leadId: l.id, data: { from: l.status, to: value } });
      }
      break;
    case 'addTag': {
      const [tag] = cleanTags([value]);
      if (!tag) return fail('Type a tag.');
      result = await query(
        `UPDATE leads SET tags = tags || jsonb_build_array($5::text), updated_at = now()
          WHERE ${where} AND jsonb_array_length(tags) < 12
            AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(tags) t WHERE lower(t) = lower($5))`, [...base, tag]);
      break;
    }
    case 'removeTag': {
      const tag = String(value ?? '').trim();
      if (!tag) return fail('Choose a tag.');
      result = await query(
        `UPDATE leads SET tags = COALESCE((SELECT jsonb_agg(t) FROM jsonb_array_elements(tags) t WHERE lower(t #>> '{}') <> lower($5)), '[]'::jsonb),
                updated_at = now()
          WHERE ${where} AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(tags) t WHERE lower(t) = lower($5))`, [...base, tag]);
      break;
    }
    case 'source':
      result = await query(`UPDATE leads SET source = $5, updated_at = now() WHERE ${where}`, [...base, cleanSource(value)]);
      break;
    case 'assign':
      if (!leadsOthers(user)) return fail('Only admins and managers can assign leads.', 403);
      if (!user.access.features.team) return fail(`Assigning leads is part of the ${PLAN_NAMES.team} plan.`, 402);
      if (value === null && !admin) return fail('Only admins can leave leads unassigned.', 403);
      if (value !== null && !(await assignable(user, value))) return fail('You can assign only to active people in your team.');
      result = await query(`UPDATE leads SET assigned_to = $5::uuid, updated_at = now() WHERE ${where}`, [...base, value]);
      if (result.rowCount) {
        const { rows: [to] } = value ? await query('SELECT name FROM users WHERE id = $1', [value]) : { rows: [{ name: 'nobody' }] };
        audit(user, 'leads.assign', `${result.rowCount} lead${result.rowCount === 1 ? '' : 's'} → ${to?.name}`);
      }
      break;
    case 'delete':
      if (!user.perms.delete) return fail('You don’t have permission to delete leads. Ask an admin.', 403);
      result = await query(`DELETE FROM leads WHERE ${where}`, base);
      if (result.rowCount) audit(user, 'leads.delete', `${result.rowCount} lead${result.rowCount === 1 ? '' : 's'}`);
      break;
    default:
      return fail('Unknown action.');
  }
  return json({ changed: result.rowCount ?? 0 });
}, { requires: 'active' });
