import { query } from '@/lib/db';
import { portalByToken, portalUnlocked, raiseFromPortal } from '@/lib/portal';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';

// POST { subject, description }: the customer asks for help from their portal. It becomes a ticket on the deal.
export async function POST(request, { params }) {
  const { token } = await params;
  if (!request.headers.get('content-type')?.includes('application/json')) return Response.json({ error: 'Request blocked.' }, { status: 403 });
  if (limited('portal-support:' + clientIp(request), 10, 60)) return Response.json({ error: 'You’ve sent several requests. Please wait a while, or call us.' }, { status: 429 });
  const portal = await portalByToken(token);
  if (!portal || !(await portalUnlocked(portal))) return Response.json({ error: 'This link has been switched off. Ask your contact for a new one.' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const subject = String(body?.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const description = String(body?.description ?? '').trim().slice(0, 4000);
  if (subject.length < 3) return Response.json({ error: 'Tell us in a few words what you need.' }, { status: 400 });
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM tickets WHERE deal_id = $1 AND source = 'portal' AND created_at > now() - interval '1 day'`, [portal.dealId]);
  if (rows[0].n >= 5) return Response.json({ error: 'You’ve sent 5 requests today. We’ll get back to you soon, or call us.' }, { status: 429 });
  const t = await raiseFromPortal(portal, subject, description);
  return Response.json({ ok: true, number: t.number }, { status: 201 });
}
