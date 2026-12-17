import { route, json, fail } from '@/lib/api';
import { leadsOthers } from '@/lib/auth';
import { fieldOverview } from '@/lib/field';

// GET ?days=30: today's visits with GPS check-ins, and each person's check-in rate (owners, admins and managers).
export const GET = route(async ({ request, user }) => {
  if (!leadsOthers(user)) return fail('Only owners, admins and managers see the team’s check-ins.', 403);
  const days = Number(new URL(request.url).searchParams.get('days'));
  return json(await fieldOverview(user, { days: [7, 30, 90].includes(days) ? days : 30, zone: user.timeZone || 'Asia/Kolkata' }));
}, { anyPlan: true });
