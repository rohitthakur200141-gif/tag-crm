import { route, json, fail } from '@/lib/api';
import { MONTH, buildReport, reportScope, thisMonth } from '@/lib/reports';

// GET ?month=YYYY-MM&person=<user id>|all
// Owners and admins: the whole company (with a per-person table) or one person. Managers: the same for their teams.
// Everyone else: only their own numbers; asking for someone else is refused.
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const month = sp.get('month') || thisMonth(user.timeZone || 'Asia/Kolkata');
  if (!MONTH.test(month)) return fail('Choose a month.');
  const asked = sp.get('person');
  const scope = await reportScope(user, asked);
  if (!scope) return fail('That team member was not found.', 404);
  if (asked && asked !== 'all' && asked !== scope.personId) return fail('You can only see your own report.', 403);
  const report = await buildReport(user, { month, person: scope.person });
  return json({ ...report, scope });
}, { anyPlan: true });
