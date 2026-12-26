import 'server-only';
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies, headers } from 'next/headers';
import { query } from './db';
import { accessFor, TRIAL_DAYS } from './plans';
import { autopayOn } from './cashfree';
import { isAdminRole, permissionsFor } from './permissions';
import { mustUse2fa, securityOf } from './security-rules';
import { fieldOf } from './field-kinds';
import { isHelper, isMainEmail } from './platform';

const scrypt = promisify(scryptCb);
const COOKIE = 'tag_session';
const SESSION_DAYS = 30;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, salt, key] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

const hashToken = token => createHash('sha256').update(token).digest('hex');

// Starts a login on a device already recorded for this person (see lib/devices.js: finishSignIn).
export async function startSession(userId, deviceId) {
  if (!deviceId) throw new Error('startSession needs a device');
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || null;
  await query('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip, device_id) VALUES ($1, $2, $3, $4, $5, $6)',
    [hashToken(token), userId, expires, (h.get('user-agent') ?? '').slice(0, 300) || null, ip?.slice(0, 60) ?? null, deviceId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  jar.delete(COOKIE);
}

// The signed-in user with their company, or null. Deactivated people are signed out, and so is a company we have blocked.
// platform: 'helper' for someone who may open the admin panel with this login (lib/platform.js), otherwise null.
// panelLink: show “Admin panel” in the menu. The main admin still needs its password and OTP (lib/admin-door.js).
// scope: the people whose leads they see (owners and admins: null = everyone; managers: their teams and themselves; others: themselves).
// perms: their permission switches. sessionId: this login. deviceId: this phone or computer (lib/devices.js).
export async function currentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.language, u.permissions, u.team_id AS "teamId", u.daily_call_target AS "dailyCallTarget",
            u.email_verified_at AS "emailVerifiedAt", u.platform_admin AS "platformAdmin", c.time_zone AS "timeZone", (c.logo IS NOT NULL) AS "hasLogo", c.logo_updated_at AS "logoUpdatedAt",
            u.company_id AS "companyId", c.name AS "companyName", c.industry, c.stages, c.fields, c.deal_stages AS "dealStages", c.lost_reasons AS "lostReasons",
            c.plan, c.seats, c.plan_expires_at AS "planExpiresAt", c.trial_started_at AS "trialStartedAt", c.grace_until AS "graceUntil",
            EXISTS (SELECT 1 FROM mandates a WHERE a.company_id = c.id AND a.status = 'active') AS autopay, c.automations_on AS "automationsOn", s.id AS "sessionId", s.device_id AS "deviceId", s.last_seen_at AS "lastSeenAt",
            (u.totp_enabled_at IS NOT NULL) AS "twoFactor", u.password_set AS "passwordSet", c.security, c.field,
            CASE WHEN u.role = 'manager' THEN (SELECT array_agg(m.id) FROM users m JOIN teams t ON t.id = m.team_id
                                               WHERE t.manager_id = u.id AND m.company_id = u.company_id) END AS "teamIds"
       FROM sessions s JOIN user_devices d ON d.id = s.device_id AND d.user_id = s.user_id
            JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = u.company_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active AND c.blocked_at IS NULL`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  // Joined while auto-pay was needed for the trial, and it has been switched off since: the 5 days begin now.
  if (row.plan === 'trial' && !row.trialStartedAt && !autopayOn()) {
    const { rows: [c] } = await query(`UPDATE companies SET trial_started_at = now(), plan_expires_at = now() + make_interval(days => $2) WHERE id = $1 AND trial_started_at IS NULL RETURNING plan_expires_at AS at`, [row.companyId, TRIAL_DAYS]);
    if (c) { row.trialStartedAt = new Date(); row.planExpiresAt = c.at; }
  }
  const { plan, seats, planExpiresAt, trialStartedAt, graceUntil, autopay, automationsOn, permissions, teamIds, lastSeenAt, security, field, platformAdmin, ...user } = row;
  user.platform = isHelper({ ...user, platformAdmin }) ? 'helper' : null;
  user.panelLink = Boolean(user.platform) || isMainEmail(user.email);
  user.field = fieldOf(field); // GPS check-in settings (lib/field-kinds.js)
  const rules = securityOf(security);
  // The company asks this person to use two-step sign-in and they haven't set it up yet: the app shows a setup screen first.
  user.mustSetup2fa = !user.twoFactor && mustUse2fa(rules, user.role);
  if (Date.now() - new Date(lastSeenAt).getTime() > 5 * 6e4) query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [user.sessionId]).catch(() => {});
  const scope = isAdminRole(user.role) ? null : [...new Set([user.id, ...(teamIds ?? [])])];
  return { ...user, scope, perms: permissionsFor(user.role, permissions), access: { ...accessFor({ plan, seats, planExpiresAt, trialStartedAt, graceUntil, automationsOn }), autopay } };
}

export const isAdmin = user => user?.role === 'owner' || user?.role === 'admin';
// Whether someone sees everyone's leads, and the ids to filter by when not: queries use
// "($n OR x = ANY($m::uuid[]))" with [seesAll(user), visibleIds(user)].
export const seesAll = user => isAdmin(user);
export const visibleIds = user => user.scope ?? [user.id];
// Owners, admins and managers (with people to look after).
export const leadsOthers = user => isAdmin(user) || (user?.role === 'manager' && (user.scope?.length ?? 0) > 1);
export const canSee = (user, userId) => seesAll(user) || visibleIds(user).includes(userId);

export function validEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// A company's sign-in rules (two-step sign-in, password length).
export async function companySecurity(companyId) {
  const { rows: [c] } = await query('SELECT security FROM companies WHERE id = $1', [companyId]);
  return securityOf(c?.security);
}

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200;
}
