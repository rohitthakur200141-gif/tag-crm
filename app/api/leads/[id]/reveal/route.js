import { findLead } from '@/lib/leads';
import { route, json, fail } from '@/lib/api';
import { audit } from '@/lib/audit';

// POST: the lead's full number (and email), for calling or WhatsApp. For people who see masked numbers,
// every reveal is written to the activity log.
export const POST = route(async ({ user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  if (!user.perms.seePhones) audit(user, 'lead.reveal_phone', `${lead.name}`, lead.id);
  return json({ phone: lead.phone, email: lead.email });
});
