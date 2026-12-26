import { route, json, fail } from '@/lib/api';
import { leadsOthers, seesAll, visibleIds } from '@/lib/auth';
import { liveTeam } from '@/lib/analytics';

// GET: who is calling now, calls today and missed callbacks for each person. Owners and admins see everyone, managers their teams. Team plan.
export const GET = route(async ({ user }) => {
  if (!leadsOthers(user)) return fail('Only admins and managers see the team.', 403);
  return json(await liveTeam(user, seesAll(user) ? null : visibleIds(user)));
}, { requires: 'team', background: true });
