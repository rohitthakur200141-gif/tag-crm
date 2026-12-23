import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { query } from './db';

// "Continue with Google" (OAuth code flow with PKCE). Shown only when both keys are set.
// 1. /api/auth/google sends the person to Google. 2. Google sends them back to /api/auth/google/callback, which checks who
// they are and notes it in google_pending. 3. /login/google and /api/auth/google/finish sign them in (or make their company).
export const googleReady = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const FLOW = 'tag_google_flow'; // on the way to Google and back
const PENDING = 'tag_google'; // vouched for by Google, not signed in yet
const MINUTES = 15;
const sha = v => createHash('sha256').update(v).digest('hex');
const rand = () => randomBytes(32).toString('base64url');
const cookie = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: MINUTES * 60 });
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const callbackUrl = base => `${base}/api/auth/google/callback`;

// Google's sign-in address for this browser. extra: { industry, language } carried through to a new company.
export async function startGoogle(base, extra) {
  const flow = { state: rand(), nonce: rand(), verifier: rand(), ...extra };
  (await cookies()).set(FLOW, Buffer.from(JSON.stringify(flow)).toString('base64url'), cookie());
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: callbackUrl(base), response_type: 'code', scope: 'openid email profile',
    state: flow.state, nonce: flow.nonce, prompt: 'select_account',
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: 'S256',
  });
  return url.toString();
}

// Back from Google. Returns true once the person is noted as vouched for, else null.
export async function finishGoogle(base, params) {
  const jar = await cookies();
  let flow = null;
  try { flow = JSON.parse(Buffer.from(jar.get(FLOW)?.value ?? '', 'base64url').toString()); } catch { /* none, or not ours */ }
  const code = params.get('code');
  // The flow is kept until they are signed in: people go back to Google and pick another account.
  if (!flow || !code || !same(flow.state, params.get('state'))) return null;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(base), grant_type: 'authorization_code', code_verifier: flow.verifier,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { console.error('Google sign-in failed:', response.status, data.error ?? ''); return null; }
  // The token comes straight from Google over HTTPS, so its signature needn't be checked again; who it is for does.
  let who;
  try { who = JSON.parse(Buffer.from(String(data.id_token).split('.')[1], 'base64url').toString()); } catch { return null; }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(who.iss) || who.aud !== process.env.GOOGLE_CLIENT_ID
    || !(who.exp * 1000 > Date.now()) || !same(who.nonce, flow.nonce) || !who.sub || !who.email || who.email_verified !== true) return null;
  const email = String(who.email).toLowerCase();
  // Google runs the mailbox itself (Gmail or Google Workspace), so it knows who owns it today.
  const googleMail = email.endsWith('@gmail.com') || Boolean(who.hd);
  const token = rand();
  await query('DELETE FROM google_pending WHERE expires_at < now()');
  await query(`INSERT INTO google_pending (token_hash, sub, email, name, google_mail, industry, language, expires_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
  [sha(token), String(who.sub), email, String(who.name ?? '').slice(0, 120), googleMail, flow.industry ?? null, flow.language ?? null, new Date(Date.now() + MINUTES * 6e4)]);
  jar.set(PENDING, token, cookie());
  return true;
}

// The person Google vouched for in this browser, with their account here if they have one.
// step: 'signup' (new here), 'link' (first time with Google: their password once), 'ready'.
export async function googlePerson() {
  const token = (await cookies()).get(PENDING)?.value;
  if (!token) return null;
  const { rows: [p] } = await query(
    `SELECT token_hash AS "hash", sub, email, name, google_mail AS "googleMail", industry, language, passed_2fa AS "passed2fa"
       FROM google_pending WHERE token_hash = $1 AND expires_at > now()`, [sha(token)]);
  if (!p) return null;
  const { rows } = await query(
    `SELECT id, name, email, role, active, company_id AS "companyId", password_hash AS "passwordHash", google_sub AS "googleSub",
            email_verified_at AS "verifiedAt", totp_enabled_at AS "twoFactorAt" FROM users WHERE google_sub = $1 OR email = $2`, [p.sub, p.email]);
  const user = rows.find(u => u.googleSub === p.sub) ?? rows[0] ?? null;
  if (!user) return { ...p, user: null, step: 'signup' };
  if (user.googleSub && user.googleSub !== p.sub) return { ...p, user, step: 'other' };
  // An owner's email that was never confirmed could have been typed in by anyone, and Google only knows today's owner of
  // mailboxes it runs. So before Google is connected, either the account's password is given, or (Gmail and Google
  // Workspace only) the old password stops working.
  const sure = p.googleMail && (user.verifiedAt || user.role !== 'owner');
  return { ...p, user, step: user.googleSub || sure ? 'ready' : 'link' };
}

export async function connectGoogle(person) {
  const { rowCount } = await query(
    `UPDATE users SET google_sub = $2, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 AND (google_sub IS NULL OR google_sub = $2)`,
    [person.user.id, person.sub]);
  return rowCount > 0;
}

export const passed2fa = person => query('UPDATE google_pending SET passed_2fa = true WHERE token_hash = $1', [person.hash]);

export async function clearGoogle(person) {
  if (person) await query('DELETE FROM google_pending WHERE token_hash = $1', [person.hash]);
  const jar = await cookies();
  jar.delete(PENDING); jar.delete(FLOW);
}
