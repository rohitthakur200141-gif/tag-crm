import { route, json, fail, readBody } from '@/lib/api';
import { findVisit } from '@/lib/realty';
import { maskLeads } from '@/lib/leads';
import { checkIn, readPosition } from '@/lib/field';

// POST { step: 'arrive' | 'leave', lat, lng, accuracy }: GPS check-in or check-out at a visit you're taking.
export const POST = route(async ({ request, user, params }) => {
  const visit = await findVisit(user, params.id);
  if (!visit) return fail('Not found.', 404);
  const body = await readBody(request) ?? {};
  if (body.step !== 'arrive' && body.step !== 'leave') return fail('Choose arrive or leave.');
  const p = readPosition(body);
  if (p.error) return fail(p.error);
  const r = await checkIn(user, visit, body.step, p.pos);
  if (r.error) return fail(r.error, r.status);
  return json({ ...r, visit: maskLeads(user, [await findVisit(user, visit.id)], 'leadPhone')[0] });
}, { requires: 'active' });
