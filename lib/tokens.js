import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { query } from './db';
import { buttonEmail, sendEmail } from './email';
import { clientIp } from './client-ip';

// One-time links for password reset and email verification. Only a hash is stored.
const hash = token => createHash('sha256').update(token).digest('hex');
const HOURS = { reset: 1, verify: 72, login2fa: 0.25 }; // login2fa: 15 minutes to type the authenticator code

export async function createToken(userId, kind) {
  const token = randomBytes(32).toString('base64url');
  await query('DELETE FROM auth_tokens WHERE user_id = $1 AND kind = $2', [userId, kind]);
  await query('INSERT INTO auth_tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, $4)',
    [hash(token), userId, kind, new Date(Date.now() + HOURS[kind] * 36e5)]);
  return token;
}

// Uses up a token. Returns the user id, or null if it is wrong, used or expired.
export async function consumeToken(token, kind) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const { rows: [row] } = await query(
    `UPDATE auth_tokens SET used_at = now() WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
    [hash(token), kind]);
  return row?.user_id ?? null;
}

// Checks a token without using it (to show the reset form only for a live link).
export async function tokenIsLive(token, kind) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return false;
  const { rows } = await query('SELECT 1 FROM auth_tokens WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now()', [hash(token), kind]);
  return rows.length > 0;
}

export async function sendVerifyEmail(user, site) {
  const token = await createToken(user.id, 'verify');
  const { html, text } = buttonEmail({
    heading: `Welcome to TAG CRM, ${user.name.split(' ')[0]}!`,
    intro: 'Please confirm this is your email address, so we can send you password resets and important account messages.',
    button: 'Verify my email', url: `${site}/verify?token=${token}`,
    outro: 'This link works for 3 days. If you didn’t create a TAG CRM account, you can ignore this email.',
  });
  return sendEmail({ to: user.email, subject: 'Verify your email for TAG CRM', html, text });
}

// For someone an admin added to their company. Confirms the address too; the admin gives them the starting password.
export async function sendTeamEmail(user, admin, site) {
  const token = await createToken(user.id, 'verify');
  const { html, text } = buttonEmail({
    heading: `${admin.name} added you to ${admin.companyName}`,
    intro: `Hi ${user.name.split(' ')[0]}, you can now use TAG CRM with your team. Confirm your email below, then sign in with ${user.email} and the starting password that ${admin.name} gives you.`,
    button: 'Confirm my email', url: `${site}/verify?token=${token}`,
    outro: 'This link works for 3 days. For your safety the password is not in this email. If you don’t know this company, you can ignore this email.',
  });
  return sendEmail({ to: user.email, subject: `${admin.name} added you to ${admin.companyName} on TAG CRM`, html, text });
}

export async function sendResetEmail(user, site) {
  const token = await createToken(user.id, 'reset');
  const { html, text } = buttonEmail({
    heading: 'Reset your password',
    intro: `Hi ${user.name.split(' ')[0]}, we got a request to reset your TAG CRM password. Click below to choose a new one.`,
    button: 'Choose a new password', url: `${site}/reset?token=${token}`,
    outro: 'This link works for 1 hour and can be used once. If you didn’t ask for this, ignore this email; your password stays the same.',
  });
  return sendEmail({ to: user.email, subject: 'Reset your TAG CRM password', html, text });
}

// Per-address limit for public endpoints (no sign-in): true when this address has made more than `max` calls in `minutes`.
export const tooMany = (request, name, max, minutes = 1) => limited(`ip:${name}:${clientIp(request)}`, max, minutes);

// Small in-memory limiter: at most `max` hits per key in `minutes`. Per server; resets on restart.
const hits = new Map();
export function limited(key, max, minutes) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter(t => now - t < minutes * 6e4);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < 36e5)) hits.delete(k);
  return false;
}
