import { route, json, fail, readBody } from '@/lib/api';
import { isAdmin, visibleIds } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { member, reassignWork } from '@/lib/team';

// POST { to, leads?, deals?, tasks? }: move someone's open work to another person in one go.
// Owners and admins: anyone. Managers: between people in their teams.
export const POST = route(async ({ request, user, params }) => {
  const from = await member(user, params.id);
  if (!from) return fail('Teammate not found.', 404);
  const body = await readBody(request) ?? {};
  const to = await member(user, body.to);
  if (!to || !to.active) return fail('Choose an active teammate to take over.');
  if (to.id === from.id) return fail('Choose someone else to take over.');
  if (!isAdmin(user) && !(user.role === 'manager' && visibleIds(user).includes(from.id) && visibleIds(user).includes(to.id))) return fail('You can move work only within your team.', 403);
  const moved = await reassignWork(user, from.id, to.id, { leads: body.leads !== false, deals: body.deals !== false, tasks: body.tasks !== false });
  audit(user, 'leads.reassign_all', `${from.name} → ${to.name}: ${moved.leads} leads, ${moved.deals} deals, ${moved.tasks} tasks`, from.id);
  return json({ moved });
}, { requires: 'team' });
