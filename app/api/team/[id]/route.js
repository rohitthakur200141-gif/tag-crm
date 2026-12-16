import { query } from '@/lib/db';
import { isAdmin, visibleIds } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { PERMISSIONS, roleLabel } from '@/lib/permissions';
import { audit } from '@/lib/audit';
import { member } from '@/lib/team';
import { isId } from '@/lib/sales';

// PATCH { role?, teamId?, permissions?: { key: true | false | null }, dailyCallTarget?, name? }
// Owners and admins change anything (not the owner's role, nor their own role). Managers set daily call targets for their teams.
export const PATCH = route(async ({ request, user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  const body = await readBody(request) ?? {};
  const admin = isAdmin(user);
  const manages = user.role === 'manager' && visibleIds(user).includes(m.id) && m.id !== user.id;
  if (!admin && !manages) return fail('Only admins can change teammates.', 403);
  if (!admin && Object.keys(body).some(k => k !== 'dailyCallTarget')) return fail('Managers can change only daily call targets.', 403);
  const changes = [];
  const v = { role: m.role, teamId: m.teamId, permissions: { ...(m.permissions ?? {}) }, target: m.dailyCallTarget, name: m.name };

  if (body.role !== undefined && body.role !== m.role) {
    if (!['admin', 'manager', 'agent'].includes(body.role)) return fail('Choose a role.');
    if (m.role === 'owner') return fail('The account owner’s role can’t be changed.', 403);
    if (m.id === user.id) return fail('You can’t change your own role.', 403);
    v.role = body.role; changes.push(`role ${roleLabel(m.role)} → ${roleLabel(body.role)}`);
  }
  if (body.teamId !== undefined && body.teamId !== m.teamId) {
    if (body.teamId !== null && (!isId(body.teamId) || !(await query('SELECT 1 FROM teams WHERE id = $1 AND company_id = $2', [body.teamId, user.companyId])).rows.length)) return fail('That team was not found.');
    v.teamId = body.teamId; changes.push('team');
  }
  if (body.permissions && typeof body.permissions === 'object') {
    for (const p of PERMISSIONS) {
      const x = body.permissions[p.key];
      if (x === undefined) continue;
      const before = v.permissions[p.key];
      if (x === null) delete v.permissions[p.key]; else v.permissions[p.key] = Boolean(x);
      if (before !== v.permissions[p.key]) changes.push(`${p.label.toLowerCase()}: ${x === null ? 'default' : x ? 'yes' : 'no'}`);
    }
  }
  if (body.dailyCallTarget !== undefined) {
    const t = body.dailyCallTarget === null || body.dailyCallTarget === '' ? null : Math.round(Number(body.dailyCallTarget));
    if (t !== null && (!Number.isFinite(t) || t < 1 || t > 1000)) return fail('A daily call target is between 1 and 1000.');
    if (t !== v.target) changes.push(`daily call target ${t ?? 'none'}`);
    v.target = t;
  }
  if (body.name !== undefined) { v.name = text(body.name, 120); if (!v.name) return fail('Enter their name.'); if (v.name !== m.name) changes.push('name'); }
  await query('UPDATE users SET role = $3, team_id = $4, permissions = $5::jsonb, daily_call_target = $6, name = $7 WHERE id = $1 AND company_id = $2',
    [m.id, user.companyId, v.role, v.teamId, JSON.stringify(v.permissions), v.target, v.name]);
  // Someone who is no longer a manager or admin stops leading their teams.
  if (v.role === 'agent') await query('UPDATE teams SET manager_id = NULL WHERE manager_id = $1 AND company_id = $2', [m.id, user.companyId]);
  if (changes.length) audit(user, 'team.change', `${m.name}: ${changes.join(', ')}`, m.id);
  return json({ ok: true });
}, { requires: 'team' });
