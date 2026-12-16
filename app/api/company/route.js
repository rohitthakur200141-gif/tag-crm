import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';

const validZone = zone => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };

// PATCH { name?, timeZone? }: owners and admins change company details.
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  const name = body?.name !== undefined ? text(body.name, 120) : null;
  if (body?.name !== undefined && !name) return fail('Enter the company name.');
  const zone = body?.timeZone !== undefined ? text(body.timeZone, 64) : null;
  if (zone !== null && !validZone(zone)) return fail('Choose a valid time zone.');
  const { rows: [c] } = await query(
    `UPDATE companies SET name = COALESCE($2, name), time_zone = COALESCE($3, time_zone) WHERE id = $1
     RETURNING name, time_zone AS "timeZone"`, [user.companyId, name, zone]);
  return json({ company: c });
}, { auth: 'admin', anyPlan: true });
