import { query } from '@/lib/db';
import { isAdmin, leadsOthers } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { listPartners, readPartner } from '@/lib/realty';
import { audit } from '@/lib/audit';

// GET: channel partners. Everyone gets the list (to tag leads); admins and managers also get the numbers.
export const GET = route(async ({ user }) => {
  const stats = leadsOthers(user);
  const partners = await listPartners(user, { stats });
  return json({ partners: stats ? partners : partners.filter(p => p.active).map(({ id, name, firm, commissionPct }) => ({ id, name, firm, commissionPct })), stats });
}, { anyPlan: true });

// POST { name, firm?, phone?, email?, rera?, commissionPct?, notes? } (admins)
export const POST = route(async ({ request, user }) => {
  if (!isAdmin(user)) return fail('Only admins can add channel partners.', 403);
  const r = readPartner(await readBody(request) ?? {}, { creating: true });
  if (r.error) return fail(r.error);
  const v = r.values;
  const { rows: [p] } = await query(
    `INSERT INTO partners (company_id, name, firm, phone, email, rera, commission_pct, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [user.companyId, v.name, v.firm ?? '', v.phone ?? '', v.email ?? '', v.rera ?? '', v.commission_pct ?? 2, v.notes ?? '']);
  audit(user, 'partner.change', `Added ${v.name}`, p.id);
  return json({ id: p.id }, 201);
}, { requires: 'active' });
