import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';

// PATCH /api/shares/:id: mark a share as sent (the WhatsApp window was opened).
// When it was sent together with other properties, all of them are marked.
export const PATCH = route(async ({ user, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(String(params.id))) return fail('Share not found.', 404);
  const { rowCount } = await query(
    'UPDATE property_shares SET sent_at = coalesce(sent_at, now()) WHERE (id = $1 OR bundle = (SELECT bundle FROM property_shares WHERE id = $1)) AND company_id = $2 AND user_id = $3',
    [params.id, user.companyId, user.id]);
  return rowCount ? json({ ok: true }) : fail('Share not found.', 404);
});
