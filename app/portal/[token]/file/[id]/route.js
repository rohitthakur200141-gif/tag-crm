import { query } from '@/lib/db';
import { logPortal, portalByToken, portalUnlocked } from '@/lib/portal';
import { serveFile } from '@/lib/serve-file';
import { isId } from '@/lib/sales';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';

// A document the team chose to show on this customer's portal (never any other file).
export async function GET(request, { params }) {
  const { token, id } = await params;
  if (limited('portal-file:' + clientIp(request), 120, 1)) return new Response('Too many requests', { status: 429 });
  const portal = await portalByToken(token);
  if (!portal || !isId(id) || !(await portalUnlocked(portal))) return new Response('Not found', { status: 404 });
  const { rows: [file] } = await query('SELECT name, mime, size, data FROM deal_files WHERE id = $1 AND deal_id = $2 AND company_id = $3 AND in_portal',
    [id, portal.dealId, portal.companyId]);
  if (!file) return new Response('Not found', { status: 404 });
  await logPortal(portal, 'file', file.name);
  return serveFile(file, { download: new URL(request.url).searchParams.get('download') === '1', cache: 'private, no-store' });
}
