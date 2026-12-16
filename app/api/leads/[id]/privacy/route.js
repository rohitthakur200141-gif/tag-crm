import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { audit } from '@/lib/audit';
import { findLead, maskLead } from '@/lib/leads';
import { eraseLead, keptRecords, leadPrivacy, personData } from '@/lib/privacy';

// A person's rights under India's DPDP Act: consent, Do Not Disturb, a copy of their data, and erasure.

// GET: owners and admins download everything held about this person (a data request). ?check=1: what erasing would keep.
export const GET = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  if (new URL(request.url).searchParams.get('check') === '1') return json({ ...(await leadPrivacy(user.companyId, lead.id)), kept: await keptRecords(user.companyId, lead.id) });
  if (!isAdmin(user)) return fail('Only owners and admins can download a person’s data.', 403);
  const data = await personData(user, lead);
  audit(user, 'privacy.export', lead.name, lead.id);
  const name = lead.name.replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'person';
  return new Response(JSON.stringify(data, null, 2), { headers: {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="data-${name}-${new Date().toISOString().slice(0, 10)}.json"`,
  } });
});

// PATCH { consent?: 'given' | 'withdrawn' | null, consentSource?, dnd?: boolean }
// Anyone who can open the lead records consent or puts them on DND. Clearing consent or taking them off DND needs an admin.
// Withdrawing consent also stops their drips and clears the callback.
export const PATCH = route(async ({ request, user, params }) => {
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request) ?? {};
  const admin = isAdmin(user);
  const changes = [];
  let consent = lead.consent, source = lead.consentSource, at = lead.consentAt, dnd = lead.dnd, dndSource = lead.dndSource;
  if (body.consent !== undefined && body.consent !== lead.consent) {
    if (![null, 'given', 'withdrawn'].includes(body.consent)) return fail('Choose given or withdrawn.');
    if (body.consent === null && !admin) return fail('Only admins can clear consent.', 403);
    if (body.consent === 'given') {
      source = text(body.consentSource, 60);
      if (!source) return fail('Say how they agreed (for example “Told us on a call”).');
    } else source = body.consent === 'withdrawn' ? text(body.consentSource, 60) || 'Asked us to stop' : null;
    consent = body.consent; at = consent ? new Date() : null;
    changes.push(consent === 'given' ? `consent given (${source})` : consent === 'withdrawn' ? 'consent withdrawn' : 'consent cleared');
  }
  if (body.dnd !== undefined && Boolean(body.dnd) !== lead.dnd) {
    if (!body.dnd && !admin) return fail('Only admins can take a number off DND.', 403);
    dnd = Boolean(body.dnd); dndSource = dnd ? text(body.dndSource, 60) || 'Marked by hand' : null;
    changes.push(dnd ? 'put on DND' : 'taken off DND');
  }
  if (!changes.length) return json({ ok: true, lead: maskLead(user, lead) });
  await query(`UPDATE leads SET consent = $3, consent_source = $4, consent_at = $5, dnd = $6, dnd_source = $7, updated_at = now(),
                      next_call_at = CASE WHEN $3 = 'withdrawn' THEN NULL ELSE next_call_at END
                WHERE id = $1 AND company_id = $2`, [lead.id, user.companyId, consent, source || null, at, dnd, dndSource]);
  if (consent === 'withdrawn' && lead.consent !== 'withdrawn') {
    await query(`UPDATE enrollments SET status = 'stopped', stop_reason = 'Asked not to be contacted', next_at = NULL WHERE lead_id = $1 AND company_id = $2 AND status = 'active'`, [lead.id, user.companyId]);
  }
  audit(user, 'privacy.consent', `${lead.name}: ${changes.join(', ')}`, lead.id);
  return json({ ok: true, lead: maskLead(user, await findLead(user, lead.id)) });
});

// DELETE { confirm: 'ERASE' }: owners and admins erase this person (a deletion request).
export const DELETE = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only owners and admins can erase a person’s data.', 403);
  const lead = await findLead(user, params.id);
  if (!lead) return fail('Lead not found.', 404);
  const body = await readBody(request) ?? {};
  if (body.confirm !== 'ERASE') return fail('Type ERASE to confirm.');
  const kept = await keptRecords(user.companyId, lead.id);
  await eraseLead(user, lead);
  return json({ ok: true, kept });
});
