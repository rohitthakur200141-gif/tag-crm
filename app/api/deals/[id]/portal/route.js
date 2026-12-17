import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { dealFor } from '@/lib/after-sale';
import { audit } from '@/lib/audit';
import { siteUrl } from '@/lib/site';
import { newPortalToken, portalForDeal } from '@/lib/portal';

const withUrl = (request, p) => (p ? { ...p, url: `${siteUrl(request)}/portal/${p.token}` } : null);

// GET: this deal's customer portal (or null), with its recent visits.
export const GET = route(async ({ request, user, params }) => {
  const r = await dealFor(user, params.id);
  if (r.error) return fail(r.error, r.status);
  return json({ portal: withUrl(request, await portalForDeal(user.companyId, r.deal.id)) });
}, { anyPlan: true });

// POST: make the portal link (or switch it back on). { renew: true } makes a new link; the old one stops working.
export const POST = route(async ({ request, user, params }) => {
  const r = await dealFor(user, params.id, { edit: true });
  if (r.error) return fail(r.error, r.status);
  const body = await readBody(request) ?? {};
  const existing = await portalForDeal(user.companyId, r.deal.id);
  if (!existing) {
    await query('INSERT INTO portals (company_id, deal_id, token, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT (deal_id) DO NOTHING',
      [user.companyId, r.deal.id, newPortalToken(), user.id]);
    audit(user, 'portal.change', `Made the customer page for ${r.deal.title}`, r.deal.id);
  } else if (body.renew) {
    await query('UPDATE portals SET token = $2, active = true, updated_at = now() WHERE id = $1', [existing.id, newPortalToken()]);
    await query('DELETE FROM portal_sessions WHERE portal_id = $1', [existing.id]);
    audit(user, 'portal.change', `New customer page link for ${r.deal.title} (old link stopped)`, r.deal.id);
  } else if (!existing.active) {
    await query('UPDATE portals SET active = true, updated_at = now() WHERE id = $1', [existing.id]);
    audit(user, 'portal.change', `Switched on the customer page for ${r.deal.title}`, r.deal.id);
  }
  return json({ portal: withUrl(request, await portalForDeal(user.companyId, r.deal.id)) });
}, { requires: 'active' });

// PATCH { active?, requireCode? }: switch the link off or on, or ask for an emailed code first.
export const PATCH = route(async ({ request, user, params }) => {
  const r = await dealFor(user, params.id, { edit: true });
  if (r.error) return fail(r.error, r.status);
  const p = await portalForDeal(user.companyId, r.deal.id);
  if (!p) return fail('Make the customer page first.', 404);
  const body = await readBody(request) ?? {};
  if (body.requireCode === true) {
    const { rows: [l] } = await query('SELECT l.email FROM deals d LEFT JOIN leads l ON l.id = d.lead_id WHERE d.id = $1', [r.deal.id]);
    if (!l?.email) return fail('Add the customer’s email to the lead first: the code is sent there.');
  }
  const active = typeof body.active === 'boolean' ? body.active : p.active;
  const requireCode = typeof body.requireCode === 'boolean' ? body.requireCode : p.requireCode;
  await query('UPDATE portals SET active = $2, require_code = $3, updated_at = now() WHERE id = $1', [p.id, active, requireCode]);
  if (!active) await query('DELETE FROM portal_sessions WHERE portal_id = $1', [p.id]);
  audit(user, 'portal.change', `Customer page for ${r.deal.title}: ${active ? 'on' : 'off'}${requireCode ? ', emailed code needed' : ''}`, r.deal.id);
  return json({ portal: withUrl(request, await portalForDeal(user.companyId, r.deal.id)) });
}, { requires: 'active' });
