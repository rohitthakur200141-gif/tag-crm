import { query } from '@/lib/db';
import { route, fail } from '@/lib/api';
import { serveFile } from '@/lib/serve-file';

// GET /api/files/:id[?download=1]: a brochure or photo from your company's library.
export const GET = route(async ({ request, user, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(String(params.id))) return fail('File not found.', 404);
  const { rows: [file] } = await query('SELECT name, mime, size, data FROM property_files WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!file) return fail('File not found.', 404);
  return serveFile(file, { download: new URL(request.url).searchParams.has('download') });
});
