import { route, json, fail, readBody } from '@/lib/api';
import { findVisit, notifyVisit } from '@/lib/realty';

// POST { kind: 'confirm' | 'reminder', channel: 'whatsapp' | 'email' | 'sms' }: tells the buyer about the visit.
export const POST = route(async ({ request, user, params }) => {
  const visit = await findVisit(user, params.id);
  if (!visit) return fail('Visit not found.', 404);
  const body = await readBody(request) ?? {};
  if (!['confirm', 'reminder'].includes(body.kind)) return fail('Choose confirmation or reminder.');
  if (!['whatsapp', 'email', 'sms'].includes(body.channel)) return fail('Choose how to send it.');
  if (visit.status !== 'scheduled') return fail('This visit isn’t coming up any more.');
  const r = await notifyVisit(user, visit, body.kind, body.channel);
  if (!r.ok) return fail(r.error ?? 'It could not be sent.');
  return json({ ok: true, link: r.link, status: r.message?.status });
}, { requires: 'active' });
