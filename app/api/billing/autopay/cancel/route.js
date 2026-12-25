import { cancelAutopay } from '@/lib/autopay';
import { route, json, fail } from '@/lib/api';

// POST {} -> auto-pay off. The trial or plan runs to the end of what they already have.
export const POST = route(async ({ user }) => {
  const r = await cancelAutopay(user);
  return r.error ? fail(r.error, 502) : json(r);
}, { auth: 'admin', anyPlan: true });
