import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { audit } from '@/lib/audit';
import { member } from '@/lib/team';

// POST: an admin switches off a teammate's two-step sign-in (they lost their phone) and signs them out.
// If the company requires it, they set it up again the next time they sign in.
export const POST = route(async ({ user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  if (m.role === 'owner' && user.role !== 'owner') return fail('Only the owner can reset the owner’s two-step sign-in.', 403);
  const { rowCount } = await query(
    `UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, recovery_codes = '[]'::jsonb
      WHERE id = $1 AND company_id = $2 AND totp_enabled_at IS NOT NULL`, [m.id, user.companyId]);
  if (!rowCount) return fail('They don’t use two-step sign-in.');
  await query('DELETE FROM sessions WHERE user_id = $1', [m.id]);
  audit(user, 'auth.2fa_reset', m.name, m.id);
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
