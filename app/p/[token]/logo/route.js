import { query } from '@/lib/db';
import { propertyForToken } from '@/lib/properties';
import { logoResponse } from '@/lib/serve-file';

// The sharing company's logo, for the buyer's property page.
export async function GET(request, { params }) {
  const { token } = await params;
  const found = await propertyForToken(token);
  if (!found) return new Response('Not found', { status: 404 });
  const { rows: [row] } = await query('SELECT logo, logo_mime FROM companies WHERE id = $1 AND logo IS NOT NULL', [found.share.companyId]);
  return row ? logoResponse(row) : new Response('Not found', { status: 404 });
}
