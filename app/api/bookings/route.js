import { route, json, fail, readBody } from '@/lib/api';
import { createBooking, findPartner, findUnit, readBooking } from '@/lib/realty';
import { findLead, maskLead } from '@/lib/leads';
import { dealFor } from '@/lib/after-sale';
import { audit } from '@/lib/audit';

// POST { unitId, leadId, dealId?, bookingDate, buyers: [...], price: {...}, plan: [{ name, dueDate, amount }],
//        tokenAmount?, tokenMode?, tokenRef?, partnerId?, commissionPct?, notes? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const unit = await findUnit(user, body.unitId);
  if (!unit) return fail('Choose the unit.');
  const lead = await findLead(user, body.leadId);
  if (!lead) return fail('Choose the buyer’s lead.');
  let deal = null;
  if (body.dealId) {
    const d = await dealFor(user, body.dealId, { edit: true });
    if (d.error) return fail(d.error, d.status);
    if (d.deal.leadId && d.deal.leadId !== lead.id) return fail('That deal belongs to another lead.');
    deal = d.deal;
  }
  let partner = null;
  if (body.partnerId) { partner = await findPartner(user, body.partnerId); if (!partner) return fail('That channel partner was not found.'); }
  const r = readBooking(body);
  if (r.error) return fail(r.error);
  const out = await createBooking(user, { unit, lead, deal, partner, values: r.values });
  if (out.error) return fail(out.error, out.status ?? 400);
  audit(user, 'booking.create', `${out.booking.number}: ${out.booking.unit.project} ${out.booking.unit.name} for ${maskLead(user, lead).name}`, out.booking.id);
  return json({ booking: out.booking }, 201);
}, { requires: 'active' });
