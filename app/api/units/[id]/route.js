import { route, json, fail } from '@/lib/api';
import { findUnit } from '@/lib/realty';

export const GET = route(async ({ user, params }) => {
  const unit = await findUnit(user, params.id);
  return unit ? json({ unit }) : fail('Unit not found.', 404);
}, { anyPlan: true });
