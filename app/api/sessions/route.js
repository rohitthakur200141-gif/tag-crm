import { query } from '@/lib/db';
import { route, json } from '@/lib/api';
import { audit } from '@/lib/audit';

// GET: where you're signed in. DELETE: sign out everywhere except this device.
export const GET = route(async ({ user }) => {
  const { rows } = await query(
    `SELECT id, created_at AS "createdAt", last_seen_at AS "lastSeenAt", user_agent AS "userAgent", ip
       FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC LIMIT 50`, [user.id]);
  return json({ sessions: rows.map(s => ({ ...s, current: s.id === user.sessionId })) });
}, { anyPlan: true });

export const DELETE = route(async ({ user }) => {
  const { rowCount } = await query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [user.id, user.sessionId]);
  audit(user, 'auth.signout_all', `${rowCount} other session${rowCount === 1 ? '' : 's'}`);
  return json({ ended: rowCount });
}, { anyPlan: true });
