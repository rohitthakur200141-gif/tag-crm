import { transaction } from '@/lib/db';
import { seesAll, visibleIds } from '@/lib/auth';
import { cleanTags, findLead } from '@/lib/leads';
import { route, json, fail, readBody } from '@/lib/api';

const UUID = /^[0-9a-f-]{36}$/i;

// POST { keepId, ids: [other lead ids] }: folds the other leads into the one kept.
// Calls, reminders and sent brochures move over; tags, details and missing fields are combined;
// the other numbers are remembered so importing them again doesn't bring the duplicate back.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const keepId = String(body?.keepId ?? '');
  const others = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))].filter(id => UUID.test(id) && id !== keepId) : [];
  if (!UUID.test(keepId) || !others.length) return fail('Choose the lead to keep and at least one to merge into it.');
  if (others.length > 9) return fail('Merge up to 10 leads at a time.');

  const merged = await transaction(async q => {
    const { rows } = await q(
      `SELECT id, name, phone, phone_key, email, status, chance, source, tags, details, next_call_at, assigned_to, alt_keys, created_at
         FROM leads WHERE id = ANY($1::uuid[]) AND company_id = $2 AND ($3 OR assigned_to = ANY($4::uuid[])) FOR UPDATE`,
      [[keepId, ...others], user.companyId, seesAll(user), visibleIds(user)]);
    const keep = rows.find(r => r.id === keepId);
    const rest = rows.filter(r => r.id !== keepId);
    if (!keep || rest.length !== others.length) return null;

    const details = {};
    for (const r of [...rest].reverse()) Object.assign(details, r.details ?? {});
    Object.assign(details, keep.details ?? {});
    const otherPhones = [...new Set(rest.map(r => r.phone).filter(p => p !== keep.phone))];
    if (otherPhones.length) {
      const before = details['Other phone'] ? String(details['Other phone']).split(/,\s*/) : [];
      details['Other phone'] = [...new Set([...before, ...otherPhones])].join(', ').slice(0, 500);
    }
    const otherEmails = rest.map(r => r.email).filter(e => e && e.toLowerCase() !== (keep.email ?? '').toLowerCase());
    const email = keep.email || otherEmails.shift() || null;
    if (otherEmails.length) details['Other email'] = [...new Set(otherEmails)].join(', ').slice(0, 500);

    const tags = cleanTags([...(keep.tags ?? []), ...rest.flatMap(r => r.tags ?? [])]);
    const callbacks = [keep, ...rest].map(r => r.next_call_at).filter(Boolean).map(d => new Date(d));
    const next = keep.next_call_at ?? (callbacks.length ? new Date(Math.min(...callbacks)) : null);
    const source = keep.source && keep.source !== 'import' ? keep.source : rest.find(r => r.source && r.source !== 'import')?.source ?? keep.source;
    const altKeys = [...new Set([...(keep.alt_keys ?? []), ...rest.flatMap(r => [r.phone_key, ...(r.alt_keys ?? [])])])].filter(k => k !== keep.phone_key);
    const created = new Date(Math.min(...[keep, ...rest].map(r => new Date(r.created_at))));
    const ids = rest.map(r => r.id);

    await q('UPDATE call_logs SET lead_id = $1 WHERE lead_id = ANY($2::uuid[])', [keep.id, ids]);
    await q('UPDATE reminders SET lead_id = $1 WHERE lead_id = ANY($2::uuid[])', [keep.id, ids]);
    await q('UPDATE property_shares SET lead_id = $1 WHERE lead_id = ANY($2::uuid[])', [keep.id, ids]);
    await q('DELETE FROM leads WHERE id = ANY($1::uuid[])', [ids]);
    await q(
      `UPDATE leads SET email = $2, details = $3::jsonb, tags = $4::jsonb, next_call_at = $5, source = $6, alt_keys = $7::text[],
              assigned_to = COALESCE(assigned_to, $8::uuid), created_at = $9, chance = $10, retry_at = NULL, updated_at = now()
        WHERE id = $1`,
      [keep.id, email, JSON.stringify(details), JSON.stringify(tags), next, source, altKeys,
        rest.find(r => r.assigned_to)?.assigned_to ?? null, created,
        keep.chance ?? rest.find(r => r.chance !== null)?.chance ?? null]);
    return { id: keep.id, count: ids.length };
  });
  if (!merged) return fail('Some of these leads were not found. Refresh and try again.', 404);
  return json({ lead: await findLead(user, merged.id), merged: merged.count });
}, { requires: 'active' });
