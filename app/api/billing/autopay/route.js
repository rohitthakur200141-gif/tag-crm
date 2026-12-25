import { startAutopay } from '@/lib/autopay';
import { siteUrl } from '@/lib/site';
import { route, json, readBody } from '@/lib/api';

// POST { plan, seats, phone? } -> a Cashfree page where the customer approves auto-pay.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const r = await startAutopay(user, { plan: body?.plan, seats: body?.seats, phone: body?.phone, site: siteUrl(request) });
  return r.error ? json({ error: r.error, needPhone: r.needPhone }, r.status) : json(r, 201);
}, { auth: 'admin', anyPlan: true });
