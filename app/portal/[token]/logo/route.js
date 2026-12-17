import { query } from '@/lib/db';
import { portalByToken } from '@/lib/portal';
import { logoResponse } from '@/lib/serve-file';

// The company's logo for its customer portal.
export async function GET(request, { params }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  if (!portal) return new Response('Not found', { status: 404 });
  const { rows: [row] } = await query('SELECT logo, logo_mime FROM companies WHERE id = $1 AND logo IS NOT NULL', [portal.companyId]);
  return row ? logoResponse(row) : new Response('Not found', { status: 404 });
}
