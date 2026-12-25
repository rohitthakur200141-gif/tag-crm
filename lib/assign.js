import 'server-only';
import { query } from './db';
import { accessFor } from './plans';

export const ASSIGN_MODES = ['owner', 'round_robin'];

// Everything capture and auto-assign need to know about a company, without a signed-in user.
export async function companyContext(companyId, q = query) {
  const { rows: [c] } = await q(
    `SELECT c.id, c.name, c.industry, c.stages, c.fields, c.plan, c.seats, c.plan_expires_at AS "planExpiresAt", c.grace_until AS "graceUntil",
            c.assign_mode AS "assignMode", c.assign_pool AS "assignPool", c.assign_rules AS "assignRules",
            (SELECT u.id FROM users u WHERE u.company_id = c.id AND u.role = 'owner' ORDER BY u.created_at LIMIT 1) AS "ownerId",
            (SELECT array_agg(u.id) FROM users u WHERE u.company_id = c.id AND u.active) AS members
       FROM companies c WHERE c.id = $1`, [companyId]);
  if (!c) return null;
  return { ...c, companyId: c.id, members: c.members ?? [], team: accessFor(c).features.team };
}

// What a rule can look at: the lead's source, or any of its details (City, Project, Budget…).
function valueFor(lead, field) {
  if (field === 'source') return lead.source ?? '';
  if (field === 'any') return [lead.source, lead.name, ...Object.values(lead.details ?? {})].join(' ');
  const key = Object.keys(lead.details ?? {}).find(k => k.toLowerCase() === String(field).toLowerCase());
  return key ? String(lead.details[key]) : '';
}

// Who a new lead goes to. Rules first (first match wins), then the company's mode.
// `fixed` is a person chosen for one source. Without the Team plan everything goes to the owner.
export async function pickAssignee(ctx, lead, { fixed = null, q = query } = {}) {
  if (!ctx.team) return ctx.ownerId;
  const member = id => id && ctx.members.includes(id);
  if (member(fixed)) return fixed;
  for (const rule of ctx.assignRules ?? []) {
    const want = String(rule?.value ?? '').trim().toLowerCase();
    if (want && member(rule.userId) && valueFor(lead, rule.field).toLowerCase().includes(want)) return rule.userId;
  }
  if (ctx.assignMode === 'round_robin') {
    const pool = (ctx.assignPool ?? []).filter(member);
    if (pool.length) {
      const { rows: [r] } = await q('UPDATE companies SET assign_cursor = assign_cursor + 1 WHERE id = $1 RETURNING assign_cursor', [ctx.companyId]);
      return pool[(r.assign_cursor - 1) % pool.length];
    }
  }
  return ctx.ownerId;
}
