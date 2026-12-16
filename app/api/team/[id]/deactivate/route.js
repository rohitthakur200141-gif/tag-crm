import { query, transaction } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { member, reassignWork } from '@/lib/team';

// POST { reassignTo? }: switch a teammate off. They are signed out everywhere and can't sign in; their calls,
// deals and notes stay. With reassignTo, their open leads, deals and tasks move to that person first.
export const POST = route(async ({ request, user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  if (m.role === 'owner') return fail('The account owner can’t be switched off.', 403);
  if (m.id === user.id) return fail('You can’t switch yourself off.', 403);
  if (!m.active) return fail(`${m.name} is already switched off.`);
  const body = await readBody(request) ?? {};
  let moved = null, to = null;
  if (body.reassignTo) {
    to = await member(user, body.reassignTo);
    if (!to || !to.active || to.id === m.id) return fail('Choose an active teammate to take over.');
    moved = await reassignWork(user, m.id, to.id);
  } else {
    await reassignWork(user, m.id, m.id, { leads: false, deals: false, tasks: false });
  }
  await transaction(async q => {
    await q('UPDATE users SET active = false, deactivated_at = now() WHERE id = $1 AND company_id = $2', [m.id, user.companyId]);
    await q('DELETE FROM sessions WHERE user_id = $1', [m.id]);
    await q('UPDATE teams SET manager_id = NULL WHERE manager_id = $1 AND company_id = $2', [m.id, user.companyId]);
  });
  audit(user, 'team.deactivate', `${m.name}${moved ? `; moved ${moved.leads} leads, ${moved.deals} deals, ${moved.tasks} tasks to ${to.name}` : ''}`, m.id);
  return json({ ok: true, moved });
}, { auth: 'admin', requires: 'team' });
