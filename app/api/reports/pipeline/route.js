import { route, json, fail } from '@/lib/api';
import { rangeAndScope } from '@/lib/reports';
import { pipelineReport } from '@/lib/analytics';

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&person=<id>|all. Owners and admins: anyone; others: only themselves.
export const GET = route(async ({ request, user }) => {
  const r = await rangeAndScope(request, user);
  if (r.error) return fail(r.error, r.status);
  return json({ ...(await pipelineReport(user, { ...r.range, person: r.scope.person })), range: r.range, scope: r.scope });
}, { anyPlan: true });
