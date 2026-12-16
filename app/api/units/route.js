import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { isId } from '@/lib/sales';
import { EFFECTIVE, readUnit } from '@/lib/realty';
import { audit } from '@/lib/audit';

const readIds = body => (Array.isArray(body?.ids) && body.ids.length && body.ids.length <= 2000 && body.ids.every(isId) ? body.ids : null);

// PATCH { ids: [...], kind?, carpet?, price?, facing?, note?, status?: available | sold | blocked }
// Changes one unit or many at once (say, the price of a whole floor). Booked units keep their status.
export const PATCH = route(async ({ request, user }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  const body = await readBody(request) ?? {};
  const ids = readIds(body);
  if (!ids) return fail('Choose the units to change.');
  const r = readUnit(body);
  if (r.error) return fail(r.error);
  const v = r.values, has = k => v[k] !== undefined;
  if (!Object.keys(v).length) return fail('Nothing to change.');
  // Status: "sold" only from booked (after registration); available / not for sale only for units that aren't booked.
  const { rows } = await query(
    `UPDATE units u SET kind = CASE WHEN $3 THEN $4 ELSE kind END, carpet = CASE WHEN $5 THEN $6::numeric ELSE carpet END,
            price = CASE WHEN $7 THEN $8::numeric ELSE price END, facing = CASE WHEN $9 THEN $10 ELSE facing END, note = CASE WHEN $11 THEN $12 ELSE note END,
            status = CASE WHEN $13::text IS NULL THEN status
                          WHEN $13 = 'sold' AND ${EFFECTIVE} IN ('booked', 'sold') THEN 'sold'
                          WHEN $13 IN ('available', 'blocked') AND ${EFFECTIVE} IN ('available', 'hold', 'blocked') THEN $13
                          ELSE status END,
            hold_lead_id = CASE WHEN $13 IN ('available', 'blocked') AND ${EFFECTIVE} <> 'booked' THEN NULL ELSE hold_lead_id END,
            hold_until = CASE WHEN $13 IN ('available', 'blocked') AND ${EFFECTIVE} <> 'booked' THEN NULL ELSE hold_until END,
            updated_at = now()
      WHERE u.company_id = $1 AND u.id = ANY($2::uuid[]) RETURNING u.id, u.status`,
    [user.companyId, ids, has('kind'), v.kind ?? '', has('carpet'), v.carpet ?? null, has('price'), v.price ?? null, has('facing'), v.facing ?? '', has('note'), v.note ?? '', v.status ?? null]);
  const skipped = v.status ? rows.filter(x => x.status !== v.status).length : 0;
  audit(user, 'inventory.change', `Changed ${rows.length} unit${rows.length === 1 ? '' : 's'}${has('price') ? ' (price)' : ''}${v.status ? ` (status ${v.status})` : ''}`);
  return json({ changed: rows.length, skipped });
}, { requires: 'active' });

// DELETE { ids }: removes units that have no active booking.
export const DELETE = route(async ({ request, user }) => {
  if (!isAdmin(user)) return fail('Only admins can change the inventory.', 403);
  const ids = readIds(await readBody(request));
  if (!ids) return fail('Choose the units to delete.');
  const { rowCount } = await query(`DELETE FROM units u WHERE u.company_id = $1 AND u.id = ANY($2::uuid[])
    AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.unit_id = u.id AND b.status = 'active')`, [user.companyId, ids]);
  audit(user, 'inventory.change', `Deleted ${rowCount} unit${rowCount === 1 ? '' : 's'}`);
  return json({ deleted: rowCount, kept: ids.length - rowCount });
}, { requires: 'active' });
