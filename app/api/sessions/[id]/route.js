import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { isId } from '@/lib/sales';

// DELETE: sign out one of your own sessions (not this one; use Sign out for that).
export const DELETE = route(async ({ user, params }) => {
  if (!isId(params.id) || params.id === user.sessionId) return fail('Session not found.', 404);
  const { rowCount } = await query('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [params.id, user.id]);
  return rowCount ? json({ ok: true }) : fail('Session not found.', 404);
}, { anyPlan: true });
