import { query } from '@/lib/db';
import { propertyForToken } from '@/lib/properties';
import { serveFile } from '@/lib/serve-file';
import { tooMany } from '@/lib/tokens';

const missing = () => new Response('Not found', { status: 404 });

// A brochure or photo of a shared property, for anyone holding the share link.
export async function GET(request, { params }) {
  if (tooMany(request, 'pfile', 120)) return new Response('Too many requests. Please wait a minute.', { status: 429 });
  const { token, fileId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(String(fileId))) return missing();
  const found = await propertyForToken(token);
  if (!found || found.property.expired) return missing();
  const { rows: [file] } = await query('SELECT name, mime, size, data FROM property_files WHERE id = $1 AND property_id = $2', [fileId, found.property.id]);
  if (!file) return missing();
  return serveFile(file, { download: new URL(request.url).searchParams.has('download'), cache: 'public, max-age=86400' });
}
