import QRCode from 'qrcode';
import { query } from '@/lib/db';
import { companySecurity, verifyPassword } from '@/lib/auth';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { limited } from '@/lib/tokens';
import { matchCode, newRecoveryCodes, newSecret, otpauthUrl } from '@/lib/totp';
import { mustUse2fa } from '@/lib/security-rules';

// Your own two-step sign-in (authenticator app).
async function mine(userId) {
  const { rows: [u] } = await query(
    `SELECT totp_secret AS secret, totp_enabled_at AS "enabledAt", totp_last_step AS "lastStep", recovery_codes AS recovery, password_hash AS hash, password_set AS "passwordSet"
       FROM users WHERE id = $1`, [userId]);
  return u;
}

export const GET = route(async ({ user }) => {
  const u = await mine(user.id);
  return json({ enabled: Boolean(u.enabledAt), enabledAt: u.enabledAt, recoveryLeft: u.enabledAt ? u.recovery.length : 0,
    required: mustUse2fa(await companySecurity(user.companyId), user.role) });
}, { anyPlan: true });

// POST { action: 'start' }: a new secret and QR code to scan (not switched on yet).
//      { action: 'confirm', code }: switches it on once the app shows the right code; returns 8 recovery codes, shown once.
//      { action: 'recovery', code }: new recovery codes (the old ones stop working).
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  if (limited('2fa:' + user.id, 20, 15)) return fail('Too many tries. Wait 15 minutes.', 429);
  const u = await mine(user.id);
  if (body.action === 'start') {
    if (u.enabledAt) return fail('Two-step sign-in is already on.');
    const secret = newSecret();
    await query('UPDATE users SET totp_secret = $2 WHERE id = $1 AND totp_enabled_at IS NULL', [user.id, secret]);
    const url = otpauthUrl(secret, user.email);
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#4a0819', light: '#ffffff' } });
    return json({ secret: secret.match(/.{1,4}/g).join(' '), qr });
  }
  if (body.action === 'confirm') {
    if (u.enabledAt) return fail('Two-step sign-in is already on.');
    if (!u.secret) return fail('Start again: scan the QR code first.');
    const step = matchCode(u.secret, body.code);
    if (step == null) return fail('That code isn’t right. Check that your phone’s time is set automatically, then try the newest code.');
    const { codes, hashes } = newRecoveryCodes();
    await query('UPDATE users SET totp_enabled_at = now(), totp_last_step = $2, recovery_codes = $3::jsonb WHERE id = $1', [user.id, step, JSON.stringify(hashes)]);
    audit(user, 'auth.2fa_on', user.email);
    return json({ ok: true, recoveryCodes: codes });
  }
  if (body.action === 'recovery') {
    if (!u.enabledAt) return fail('Switch on two-step sign-in first.');
    const step = matchCode(u.secret, body.code, u.lastStep);
    if (step == null) return fail('That code isn’t right. Type the newest code from your app.');
    const { codes, hashes } = newRecoveryCodes();
    await query('UPDATE users SET totp_last_step = $2, recovery_codes = $3::jsonb WHERE id = $1', [user.id, step, JSON.stringify(hashes)]);
    return json({ ok: true, recoveryCodes: codes });
  }
  return fail('Unknown action.');
}, { anyPlan: true });

// DELETE { password }: switches it off (not allowed when the company requires it for you).
export const DELETE = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  if (limited('2fa:' + user.id, 20, 15)) return fail('Too many tries. Wait 15 minutes.', 429);
  if (mustUse2fa(await companySecurity(user.companyId), user.role)) return fail('Your company requires two-step sign-in, so it can’t be switched off.', 403);
  const u = await mine(user.id);
  if (!u.passwordSet) return fail('Choose a password first: Settings, then Password.', 403);
  if (!(await verifyPassword(String(body.password ?? ''), u.hash))) return fail('Your password is not right.', 403);
  await query('UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, recovery_codes = \'[]\'::jsonb WHERE id = $1', [user.id]);
  audit(user, 'auth.2fa_off', user.email);
  return json({ ok: true });
}, { anyPlan: true });
