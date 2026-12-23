import { createHash } from 'node:crypto';
import { query } from '@/lib/db';
import { finishSignIn } from '@/lib/devices';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { consumeToken, limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { matchCode, useRecoveryCode } from '@/lib/totp';
import { clearGoogle, googlePerson, passed2fa } from '@/lib/google';

// POST { ticket, code }: the second step of signing in. code is the 6-digit authenticator code,
// or one of the recovery codes. The ticket (from the password step) lasts 15 minutes; 5 wrong codes use it up.
const tries = new Map();
export const POST = route(async ({ request }) => {
  const body = await readBody(request);
  const ticket = typeof body?.ticket === 'string' ? body.ticket : '';
  const code = String(body?.code ?? '').trim();
  if (limited('code-ip:' + clientIp(request), 30, 15)) return fail('Too many attempts. Try again in 15 minutes.', 429);
  if (!ticket || ticket.length > 100) return fail('Please sign in again.', 401);
  const key = createHash('sha256').update(ticket).digest('hex');
  const { rows: [row] } = await query(
    `SELECT u.id, u.name, u.email, u.role, u.company_id AS "companyId", u.active, u.totp_secret AS secret, u.totp_last_step AS "lastStep", u.recovery_codes AS recovery
       FROM auth_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.kind = 'login2fa' AND t.used_at IS NULL AND t.expires_at > now() AND u.totp_enabled_at IS NOT NULL`, [key]);
  if (!row) return fail('That sign-in took too long. Please enter your password again.', 401);
  if (!row.active) return fail('Your account has been switched off. Ask your company’s admin to switch it back on.', 403);

  let ok = false, usedRecovery = false;
  const step = matchCode(row.secret, code, row.lastStep);
  if (step != null) {
    // Saving the step stops the same code being used twice.
    const { rowCount } = await query('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)', [row.id, step]);
    ok = rowCount > 0;
  } else if (!/^\d+$/.test(code.replace(/\s/g, ''))) {
    const left = useRecoveryCode(row.recovery, code);
    if (left) {
      await query('UPDATE users SET recovery_codes = $2::jsonb WHERE id = $1', [row.id, JSON.stringify(left)]);
      ok = true; usedRecovery = left.length;
    }
  }
  if (!ok) {
    const n = (tries.get(key) ?? 0) + 1;
    tries.set(key, n);
    if (n >= 5) { await consumeToken(ticket, 'login2fa'); tries.delete(key); return fail('Too many wrong codes. Please enter your password again.', 401); }
    return fail('That code isn’t right. Check the time on your phone and try the newest code.', 400);
  }
  tries.delete(key);
  if (!(await consumeToken(ticket, 'login2fa'))) return fail('Please sign in again.', 401);
  // They came through Google: a new phone or computer then needs no emailed code either.
  const person = await googlePerson();
  const google = Boolean(person?.user?.googleSub && person.user.id === row.id);
  if (google) await passed2fa(person);
  const result = await finishSignIn(row, request, { google });
  if (result.ok && google) await clearGoogle(person);
  if (result.error) return fail(result.error, result.status);
  if (result.ok) audit(row, 'auth.login', `${row.email}${usedRecovery !== false ? ` (recovery code, ${usedRecovery} left)` : ' (with authenticator)'}`);
  return json({ ...result, recoveryLeft: usedRecovery === false ? undefined : usedRecovery });
}, { auth: 'none' });
