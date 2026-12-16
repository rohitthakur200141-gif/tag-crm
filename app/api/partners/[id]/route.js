import { query } from '@/lib/db';
import { isAdmin, leadsOthers } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { findPartner, partnerBookings, readPartner } from '@/lib/realty';
import { audit } from '@/lib/audit';

// GET: the partner's bookings and commission (admins and managers).
export const GET = route(async ({ user, params }) => {
  if (!leadsOthers(user)) return fail('Only admins and managers can see partner commission.', 403);
  const p = await findPartner(user, params.id);
  if (!p) return fail('Partner not found.', 404);
  return json({ partner: p, bookings: await partnerBookings(user, p.id) });
}, { anyPlan: true });

export const PATCH = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change channel partners.', 403);
  const p = await findPartner(user, params.id);
  if (!p) return fail('Partner not found.', 404);
  const r = readPartner(await readBody(request) ?? {});
  if (r.error) return fail(r.error);
  const keys = Object.keys(r.values);
  if (!keys.length) return json({ ok: true });
  await query(`UPDATE partners SET ${keys.map((k, i) => `${k} = $${i + 3}`).join(', ')} WHERE id = $1 AND company_id = $2`, [p.id, user.companyId, ...keys.map(k => r.values[k])]);
  audit(user, 'partner.change', `Changed ${p.name}`, p.id);
  return json({ ok: true });
}, { requires: 'active' });

// Leads and bookings keep their history; they just lose the partner tag. Partners with bookings are switched off instead.
export const DELETE = route(async ({ user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can remove channel partners.', 403);
  const p = await findPartner(user, params.id);
  if (!p) return fail('Partner not found.', 404);
  const { rows: [b] } = await query(`SELECT count(*)::int AS n FROM bookings WHERE partner_id = $1 AND status = 'active'`, [p.id]);
  if (b.n) return fail(`${p.name} has ${b.n} booking${b.n === 1 ? '' : 's'}, so they can’t be deleted. Switch them off instead.`);
  await query('DELETE FROM partners WHERE id = $1 AND company_id = $2', [p.id, user.companyId]);
  audit(user, 'partner.change', `Deleted ${p.name}`, p.id);
  return json({ ok: true });
}, { requires: 'active' });
