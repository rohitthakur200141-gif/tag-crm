import { query } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail, readBody, cleanPhone } from '@/lib/api';
import { findProperty, newToken } from '@/lib/properties';
import { siteUrl } from '@/lib/site';

// POST { leadId?, phone? } → a share link for this property, tied to that lead.
// The share counts as sent once PATCH /api/shares/:id { sent: true } is called.
export const POST = route(async ({ request, user, params }) => {
  const property = await findProperty(user, params.id);
  if (!property) return fail('Property not found.', 404);
  if (property.expired) return fail('This property’s listing has ended. Extend its “keep until” date to share it.');
  const body = await readBody(request);
  let lead = null;
  if (body?.leadId) {
    lead = await findLead(user, body.leadId);
    if (!lead) return fail('Lead not found.', 404);
  }
  const phone = lead?.phone ?? (body?.phone ? cleanPhone(body.phone) : null);
  if (body?.phone && !lead && !phone) return fail('That phone number is not valid.');

  // Reuse an unsent link for the same lead and property, so retyping doesn't pile up rows.
  const { rows: [open] } = await query(
    `SELECT id, token FROM property_shares WHERE property_id = $1 AND user_id = $2 AND sent_at IS NULL AND bundle IS NULL
        AND lead_id IS NOT DISTINCT FROM $3 AND phone IS NOT DISTINCT FROM $4 ORDER BY created_at DESC LIMIT 1`,
    [property.id, user.id, lead?.id ?? null, phone]);
  const share = open ?? (await query(
    `INSERT INTO property_shares (token, company_id, property_id, lead_id, user_id, phone) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, token`,
    [newToken(), user.companyId, property.id, lead?.id ?? null, user.id, phone])).rows[0];
  return json({ share: { id: share.id, url: `${siteUrl(request)}/p/${share.token}` }, lead: lead && { id: lead.id, name: lead.name, phone: lead.phone } });
}, { requires: 'active' });
