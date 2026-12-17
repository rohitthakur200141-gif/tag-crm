import { query } from '@/lib/db';
import { verifyPassword } from '@/lib/auth';
import { finishSignIn } from '@/lib/devices';
import { route, json, fail, readBody, text } from '@/lib/api';
import { audit } from '@/lib/audit';
import { createToken, limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';

// Simple per-email limiter: 10 failed attempts locks that email for 15 minutes.
// In-memory, so it resets on restart and is per server; move to Redis when running several servers.
const failures = new Map();
const WINDOW = 15 * 60 * 1000;

export const POST = route(async ({ request }) => {
  const body = await readBody(request);
  const email = text(body?.email, 254).toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';
  if (limited('login-ip:' + clientIp(request), 60, 15)) return fail('Too many sign-in attempts from here. Try again in 15 minutes.', 429);
  const record = failures.get(email);
  if (record && record.count >= 10 && Date.now() - record.since < WINDOW) {
    return fail('Too many attempts. Try again in 15 minutes.', 429);
  }

  const { rows: [user] } = await query('SELECT id, name, company_id AS "companyId", active, password_hash, totp_enabled_at AS "twoFactorAt" FROM users WHERE email = $1', [email]);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    const next = record && Date.now() - record.since < WINDOW ? record : { count: 0, since: Date.now() };
    next.count++;
    failures.set(email, next);
    return fail('Email or password is incorrect.', 401);
  }
  failures.delete(email);
  if (!user.active) {
    audit(user, 'auth.login_blocked', email);
    return fail('Your account has been switched off. Ask your company’s admin to switch it back on.', 403);
  }
  // Two-step sign-in: the password was right; now the authenticator code (see /api/auth/login/code).
  if (user.twoFactorAt) return json({ twoFactor: true, ticket: await createToken(user.id, 'login2fa') });
  // One phone and one computer per login: a new device needs a code emailed to them (lib/devices.js).
  const result = await finishSignIn({ ...user, email }, request);
  if (result.error) return fail(result.error, result.status);
  if (result.ok) audit(user, 'auth.login', email);
  return json(result);
}, { auth: 'none' });
