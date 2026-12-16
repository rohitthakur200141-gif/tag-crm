import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { audit } from '@/lib/audit';
import { member } from '@/lib/team';

// POST: sign a teammate out on every device (for example a lost phone). They can sign in again.
export const POST = route(async ({ user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  const { rowCount } = await query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [m.id, user.sessionId]);
  audit(user, 'team.signout', `${m.name} (${rowCount} session${rowCount === 1 ? '' : 's'})`, m.id);
  return json({ ok: true, ended: rowCount });
}, { auth: 'admin' });
