import { portalByToken, sendPortalCode, verifyPortalCode } from '@/lib/portal';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';

// POST { send: true }: email the customer a code. POST { code }: check it (this browser then stays unlocked).
// Public (no sign-in): the portal link is the key.
export async function POST(request, { params }) {
  const { token } = await params;
  if (!request.headers.get('content-type')?.includes('application/json')) return Response.json({ error: 'Request blocked.' }, { status: 403 });
  if (limited('portal-code:' + clientIp(request), 20, 15)) return Response.json({ error: 'Too many tries. Please wait 15 minutes.' }, { status: 429 });
  const portal = await portalByToken(token);
  if (!portal) return Response.json({ error: 'This link has been switched off. Ask your contact for a new one.' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const r = body?.send ? await sendPortalCode(portal) : await verifyPortalCode(portal, body?.code);
  return r.error ? Response.json({ error: r.error }, { status: r.status }) : Response.json(r);
}
