import { route, json, fail } from '@/lib/api';
import { rangeAndScope } from '@/lib/reports';
import { businessAnalytics } from '@/lib/business';

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&person=<id>|all. Owners, admins and managers: the people they look after; others: only themselves.
export const GET = route(async ({ request, user }) => {
  const r = await rangeAndScope(request, user);
  if (r.error) return fail(r.error, r.status);
  return json({ ...(await businessAnalytics(user, { ...r.range, person: r.scope.person })), range: r.range, scope: r.scope });
}, { anyPlan: true });
