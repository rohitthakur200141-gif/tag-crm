import { route, json, fail } from '@/lib/api';
import { rangeAndScope } from '@/lib/reports';
import { leadsReport } from '@/lib/analytics';
import { maskLeads } from '@/lib/leads';

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&person=<id>|all. Owners and admins: anyone; others: only themselves.
export const GET = route(async ({ request, user }) => {
  const r = await rangeAndScope(request, user);
  if (r.error) return fail(r.error, r.status);
  const report = await leadsReport(user, { ...r.range, person: r.scope.person });
  return json({ ...report, untouched: maskLeads(user, report.untouched), range: r.range, scope: r.scope });
}, { anyPlan: true });
