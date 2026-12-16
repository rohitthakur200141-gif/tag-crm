import { query } from '@/lib/db';
import { route, fail } from '@/lib/api';
import { SLOTS } from '@/lib/greetings';

// GET: plays one greeting clip, for anyone signed in to the company. ?v= changes when it is replaced, so it can be cached.
export const GET = route(async ({ user, params }) => {
  if (!SLOTS.includes(params.slot)) return fail('Not found.', 404);
  const { rows: [c] } = await query('SELECT mime, data FROM greeting_clips WHERE company_id = $1 AND slot = $2', [user.companyId, params.slot]);
  if (!c) return fail('Not found.', 404);
  return new Response(c.data, { headers: {
    'content-type': c.mime, 'content-length': String(c.data.length), 'cache-control': 'private, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  } });
}, { anyPlan: true });
