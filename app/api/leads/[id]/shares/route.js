import { findLead } from '@/lib/leads';
import { route, json, fail } from '@/lib/api';
import { sharesForLead } from '@/lib/properties';

// GET: the brochures sent to this lead, and how often each was opened.
export const GET = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  return json({ shares: await sharesForLead(user, lead.id) });
});
