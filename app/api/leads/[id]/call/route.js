import { query } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail } from '@/lib/api';
import { siteUrl } from '@/lib/site';
import { isConnected, loadChannel } from '@/lib/channels';
import { placeCall } from '@/lib/telephony';

// POST: call this lead through the company's cloud telephony. The provider rings your phone (from Settings → Profile) first.
export const POST = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const ch = await loadChannel(user.companyId, 'telephony');
  if (!isConnected('telephony', ch)) return fail('Cloud calling isn’t connected. An admin can connect it in Connect apps → WhatsApp, email & SMS.');
  if (!user.phone) return fail('Add your mobile number in Settings → Profile first. The call rings you there.');
  const callbackUrl = `${siteUrl(request)}/api/hooks/telephony/${ch.inboundToken}`;
  const r = await placeCall(ch, { agentPhone: user.phone, leadPhone: lead.phone, callbackUrl });
  if (!r.ok) return fail(r.error);
  await query(`INSERT INTO phone_calls (company_id, lead_id, user_id, provider, provider_call_id) VALUES ($1, $2, $3, $4, $5)`,
    [user.companyId, lead.id, user.id, ch.settings.provider, r.id ?? null]);
  return json({ ok: true, message: 'Your phone will ring now. Pick up to be connected.' }, 201);
}, { requires: 'active' });
