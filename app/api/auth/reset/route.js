import { createHash } from 'node:crypto';
import { query, transaction } from '@/lib/db';
import { companySecurity, hashPassword } from '@/lib/auth';
import { finishSignIn } from '@/lib/devices';
import { consumeToken, limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { passwordProblem } from '@/lib/security-rules';
import { route, json, fail, readBody } from '@/lib/api';

// POST { token, password }: sets a new password from an emailed link, signs out every
// other device, and signs this one in (unless they use two-step sign-in: then they sign in with their code).
export const POST = route(async ({ request }) => {
  if (limited('reset-ip:' + clientIp(request), 20, 15)) return fail('Too many tries. Wait 15 minutes.', 429);
  const body = await readBody(request);
  const token = typeof body?.token === 'string' && body.token.length <= 100 ? body.token : '';
  const { rows: [owner] } = await query(
    `SELECT u.company_id AS "companyId" FROM auth_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.kind = 'reset' AND t.used_at IS NULL AND t.expires_at > now()`, [createHash('sha256').update(token).digest('hex')]);
  if (!owner) return fail('This reset link has expired or was already used. Ask for a new one.', 410);
  const problem = passwordProblem(body?.password, await companySecurity(owner.companyId));
  if (problem) return fail(problem);
  const hash = await hashPassword(body.password);
  const userId = await consumeToken(token, 'reset');
  if (!userId) return fail('This reset link has expired or was already used. Ask for a new one.', 410);
  const u = await transaction(async q => {
    const { rows: [row] } = await q(`UPDATE users SET password_hash = $2, password_set = true, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1
      RETURNING id, name, email, company_id AS "companyId", totp_enabled_at`, [userId, hash]);
    await q('DELETE FROM sessions WHERE user_id = $1', [userId]);
    return row;
  });
  if (u.totp_enabled_at) return json({ ok: true, signIn: true });
  // The password is saved either way; on a new phone or computer they also enter an emailed code.
  const result = await finishSignIn(u, request);
  if (result.error) return json({ ok: true, signIn: true });
  return json(result);
}, { auth: 'none' });
