import { query } from '@/lib/db';
import { docByToken } from '@/lib/after-sale';
import { logoResponse } from '@/lib/serve-file';

export async function GET(request, { params }) {
  const { token } = await params;
  const doc = await docByToken(token);
  if (!doc) return new Response('Not found', { status: 404 });
  const { rows: [row] } = await query('SELECT logo, logo_mime FROM companies WHERE id = $1 AND logo IS NOT NULL', [doc.companyId]);
  return row ? logoResponse(row) : new Response('Not found', { status: 404 });
}
