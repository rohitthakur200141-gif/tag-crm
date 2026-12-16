import { query } from '@/lib/db';
import { formForToken } from '@/lib/form-source';
import { logoResponse } from '@/lib/serve-file';

export async function GET(request, { params }) {
  const { token } = await params;
  const form = await formForToken(token);
  if (!form) return new Response('Not found', { status: 404 });
  const { rows: [row] } = await query('SELECT logo, logo_mime FROM companies WHERE id = $1 AND logo IS NOT NULL', [form.companyId]);
  return row ? logoResponse(row) : new Response('Not found', { status: 404 });
}
