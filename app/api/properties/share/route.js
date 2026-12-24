import { query, transaction } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail, readBody, cleanPhone } from '@/lib/api';
import { newToken } from '@/lib/properties';
import { siteUrl } from '@/lib/site';

const MAX = 20;

// POST { items: [{ id, recommended }], leadId?, phone? } → one link that shows all these properties, recommended ones first.
// Counts as sent once PATCH /api/shares/:id is called with the returned id.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const asked = Array.isArray(body?.items) ? body.items : [];
  const ids = asked.map(i => String(i?.id));
  if (ids.length < 2) return fail('Choose two or more to send together.');
  if (ids.length > MAX) return fail(`You can send up to ${MAX} together.`);
  if (new Set(ids).size !== ids.length || ids.some(id => !/^[0-9a-f-]{36}$/i.test(id))) return fail('Choose them again, please.');
  const { rows } = await query('SELECT id, name, keep_until AS "keepUntil" FROM properties WHERE company_id = $1 AND id = ANY($2::uuid[])', [user.companyId, ids]);
  if (rows.length !== ids.length) return fail('One of them was deleted. Choose again.', 404);
  const ended = rows.find(p => p.keepUntil && new Date(p.keepUntil).getTime() < Date.now());
  if (ended) return fail(`${ended.name} has ended. Take it out, or extend its “keep until” date.`);

  let lead = null;
  if (body.leadId) {
    lead = await findLead(user, body.leadId);
    if (!lead) return fail('Lead not found.', 404);
  }
  const phone = lead?.phone ?? (body.phone ? cleanPhone(body.phone) : null);
  if (body.phone && !lead && !phone) return fail('That phone number is not valid.');

  const items = asked.map(i => ({ id: String(i.id).toLowerCase(), recommended: i.recommended === true })).sort((a, b) => b.recommended - a.recommended);
  const reply = r => json({ share: { id: r.id, url: `${siteUrl(request)}/picks/${r.bundle}` } });

  // Reuse an unsent link with exactly the same choices and person, so going back and forth doesn't pile up rows.
  const { rows: [open] } = await query(
    `SELECT bundle, (array_agg(id ORDER BY position))[1] AS id FROM property_shares
      WHERE company_id = $1 AND user_id = $2 AND bundle IS NOT NULL AND sent_at IS NULL AND lead_id IS NOT DISTINCT FROM $3 AND phone IS NOT DISTINCT FROM $4
      GROUP BY bundle HAVING string_agg(property_id::text || recommended::text, ',' ORDER BY position) = $5 LIMIT 1`,
    [user.companyId, user.id, lead?.id ?? null, phone, items.map(i => i.id + i.recommended).join(',')]);
  if (open) return reply(open);

  const bundle = newToken();
  const id = await transaction(async q => {
    let first;
    for (const [n, i] of items.entries()) {
      const { rows: [row] } = await q(
        `INSERT INTO property_shares (token, company_id, property_id, lead_id, user_id, phone, bundle, position, recommended) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [newToken(), user.companyId, i.id, lead?.id ?? null, user.id, phone, bundle, n, i.recommended]);
      first ??= row.id;
    }
    return first;
  });
  return reply({ id, bundle });
}, { requires: 'active' });
