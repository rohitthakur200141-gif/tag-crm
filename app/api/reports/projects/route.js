import { route, json, fail } from '@/lib/api';
import { rangeAndScope } from '@/lib/reports';
import { projectReport } from '@/lib/realty';

// GET ?from=&to=&person=: leads, site visits, bookings and ₹ per project and per channel partner.
export const GET = route(async ({ request, user }) => {
  const r = await rangeAndScope(request, user);
  if (r.error) return fail(r.error, r.status);
  return json({ ...(await projectReport(user, { ...r.range, person: r.scope.person })), range: r.range, scope: r.scope });
}, { anyPlan: true });
