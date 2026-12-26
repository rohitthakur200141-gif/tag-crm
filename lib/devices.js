import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { query, transaction } from './db';
import { startSession } from './auth';
import { audit } from './audit';
import { sendEmail, buttonEmail } from './email';
import { emailLinkBase } from './site';
import { SUPPORT_EMAIL } from './plans';

// One phone and one computer per login, so one paid seat can't be shared by a whole team.
// A device is a browser, known by the long-lived tag_device cookie. The very first phone and the very first
// computer are recorded freely; any later change needs a 6-digit code emailed to the person, and at most
// MAX_SWITCHES changes are allowed in WINDOW_DAYS. TAG CRM support can clear the count: admin panel → Contacts → the person.
export const MAX_SWITCHES = 3;
export const WINDOW_DAYS = 30;
const CODE_MINUTES = 15;
const MAX_TRIES = 5;
const MAX_SENDS = 3;
const DEVICE_COOKIE = 'tag_device';

const sha = value => createHash('sha256').update(value).digest('hex');
const PHONE = /Android|iPhone|iPad|iPod|Mobile|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile/i;
export const deviceKind = ua => (PHONE.test(String(ua ?? '')) ? 'phone' : 'computer');
export const KIND_WORD = { phone: 'phone', computer: 'computer' };

// A short name for a device from its browser description, e.g. "Chrome on Android".
export function deviceLabel(ua) {
  const s = String(ua ?? '');
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Mac OS X/.test(s) ? 'Mac' : /Windows/.test(s) ? 'Windows' : /CrOS/.test(s) ? 'Chromebook' : /Linux/.test(s) ? 'Linux' : '';
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /CriOS|Chrome\//.test(s) ? 'Chrome' : /FxiOS|Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' on ') || 'Unknown device';
}

const maskEmail = email => {
  const [name, domain] = String(email).split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, name.length - 2)))}@${domain}`;
};

// This browser's device id (made the first time), as the hash stored in the database.
async function thisDevice() {
  const jar = await cookies();
  let token = jar.get(DEVICE_COOKIE)?.value;
  if (!token || token.length < 30 || token.length > 100) {
    token = randomBytes(32).toString('base64url');
    jar.set(DEVICE_COOKIE, token, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
      expires: new Date(Date.now() + 5 * 365 * 864e5),
    });
  }
  const h = await headers();
  const ua = (h.get('user-agent') ?? '').slice(0, 300);
  const ip = (h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || '').slice(0, 60) || null;
  return { hash: sha(token), ua, ip, kind: deviceKind(ua) };
}

// How many changes are left, and when the next one frees up when none are.
export async function switchAllowance(userId, kind, q = query) {
  const { rows } = await q(
    `SELECT created_at FROM device_events WHERE user_id = $1 AND kind = $2 AND event = 'switch' AND created_at > now() - make_interval(days => $3)
      ORDER BY created_at`, [userId, kind, WINDOW_DAYS]);
  const left = Math.max(0, MAX_SWITCHES - rows.length);
  const nextAt = left === 0 ? new Date(new Date(rows[0].created_at).getTime() + WINDOW_DAYS * 864e5) : null;
  return { left, nextAt };
}

// A company we have blocked in the admin panel: nobody there can sign in.
async function blocked(companyId) {
  const { rows } = await query('SELECT 1 FROM companies WHERE id = $1 AND blocked_at IS NOT NULL', [companyId]);
  return rows.length ? { status: 403, error: `This company’s TAG CRM account is closed. Please write to ${SUPPORT_EMAIL}.` } : null;
}

const dateText = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

// The last step of every sign-in (password, authenticator code, password reset, sign-up).
// user: { id, name, email, companyId }. Returns one of:
//   { ok: true }                                   signed in on a device already theirs (or their first phone/computer)
//   { deviceCode: true, ticket, kind, emailHint, other }   a new device: a code was emailed; finish at /api/auth/login/device
//   { deviceSwitch: true, kind, other, left }     Google only: ask them to confirm moving to this device, then call again with confirmed
//   { error, status }                              too many changes lately
// google: Google has just confirmed who they are, which is as good as a code sent to their email.
export async function finishSignIn(user, request, { google = false, confirmed = false } = {}) {
  const closed = await blocked(user.companyId);
  if (closed) return closed;
  const device = await thisDevice();
  const { rows: [known] } = await query('SELECT id, device_hash AS hash, user_agent AS ua, last_seen_at AS "lastSeenAt" FROM user_devices WHERE user_id = $1 AND kind = $2', [user.id, device.kind]);
  if (known && known.hash === device.hash) {
    await query('UPDATE user_devices SET last_seen_at = now(), user_agent = $2, ip = $3 WHERE id = $1', [known.id, device.ua || null, device.ip]);
    await startSession(user.id, known.id);
    return { ok: true };
  }
  if (!known) {
    // Their very first phone (or computer) needs no code. Later ones do, even after removing the old one.
    const first = await transaction(async q => {
      await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      const { rows: before } = await q('SELECT 1 FROM device_events WHERE user_id = $1 AND kind = $2 LIMIT 1', [user.id, device.kind]);
      if (before.length) return null;
      const { rows: [d] } = await q(
        `INSERT INTO user_devices (user_id, kind, device_hash, user_agent, ip) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, kind) DO NOTHING RETURNING id`, [user.id, device.kind, device.hash, device.ua || null, device.ip]);
      if (!d) return null;
      await q(`INSERT INTO device_events (user_id, kind, event, user_agent) VALUES ($1, $2, 'first', $3)`, [user.id, device.kind, device.ua || null]);
      return d.id;
    });
    if (first) {
      await startSession(user.id, first);
      return { ok: true };
    }
  }
  const { left, nextAt } = await switchAllowance(user.id, device.kind);
  if (left === 0) {
    audit(user, 'auth.device_blocked', `${deviceLabel(device.ua)} (${device.kind}): change limit reached`);
    return {
      status: 403,
      error: `This account has already changed ${device.kind} ${MAX_SWITCHES} times in the last ${WINDOW_DAYS} days. `
        + `Each login works on one phone and one computer. Use your usual ${device.kind}, or try again from ${dateText(nextAt)}. `
        + 'If you lost your device, contact TAG CRM support.',
    };
  }
  if (google) {
    if (!confirmed) return { deviceSwitch: true, kind: device.kind, left, other: known ? { label: deviceLabel(known.ua), lastSeenAt: known.lastSeenAt } : null };
    const result = await transaction(q => replaceDevice(q, user.id, device.kind, device));
    if (result.error) return result;
    await switched(user, device.kind, device, result, request);
    return { ok: true, left: result.left };
  }
  const ticket = randomBytes(32).toString('base64url');
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  await query('DELETE FROM device_challenges WHERE user_id = $1 AND (kind = $2 OR expires_at < now())', [user.id, device.kind]);
  await query(
    `INSERT INTO device_challenges (ticket_hash, user_id, kind, device_hash, code_hash, expires_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [sha(ticket), user.id, device.kind, device.hash, sha(`${ticket}:${code}`), new Date(Date.now() + CODE_MINUTES * 6e4)]);
  if (!(await sendCode(user, code, device, known))) {
    await query('DELETE FROM device_challenges WHERE ticket_hash = $1', [sha(ticket)]);
    return NOT_SENT;
  }
  return {
    deviceCode: true, ticket, kind: device.kind, emailHint: maskEmail(user.email), left,
    other: known ? { label: deviceLabel(known.ua), lastSeenAt: known.lastSeenAt } : null,
  };
}

// The email with the code didn't go out: say so, rather than leaving them waiting for it.
const NOT_SENT = { status: 503, error: 'We couldn’t email your sign-in code right now. Use your usual phone or computer, or contact TAG CRM support.' };

// Answers whether the email was accepted for sending.
async function sendCode(user, code, device, known) {
  const first = String(user.name ?? '').split(' ')[0] || 'there';
  const intro = `Hi ${first}, someone (hopefully you) is signing in to TAG CRM on a new ${device.kind}: ${deviceLabel(device.ua)}. `
    + `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`
    + (known ? ` Using it signs out your old ${device.kind} (${deviceLabel(known.ua)}).` : '');
  const text = `New ${device.kind} sign-in\n\n${intro}\n\nYour code: ${code}\n\nIf this wasn't you, don't share the code, and change your password.\n\nTAG CRM by Taskaura Global`;
  const html = `<!doctype html><html><body style="margin:0;background:#e8f1fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#1844b5;padding:18px 28px;color:#ffffff;font-weight:800;font-size:18px">TAG CRM</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 12px;font-size:22px">Your sign-in code</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#2d3543">${intro.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</p>
<p style="margin:0 0 18px;font-size:34px;font-weight:800;letter-spacing:.3em">${code}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#4d5d76">If this wasn’t you, don’t share the code with anyone, and change your password.</p>
</td></tr></table><p style="font-size:12px;color:#687a97;margin-top:16px">TAG CRM by Taskaura Global</p></td></tr></table></body></html>`;
  return (await sendEmail({ to: user.email, subject: `${code} is your TAG CRM code for a new ${device.kind}`, html, text })).ok;
}

// Checks the emailed code. On success the new device replaces the old one (which is signed out) and this browser is signed in.
export async function confirmDevice(ticket, code, request) {
  if (typeof ticket !== 'string' || ticket.length < 20 || ticket.length > 100) return { error: 'Please sign in again.', status: 401 };
  const device = await thisDevice();
  const ticketHash = sha(ticket);
  const { rows: [ch] } = await query(
    `SELECT c.*, u.name, u.email, u.company_id AS "companyId", u.role, u.active FROM device_challenges c JOIN users u ON u.id = c.user_id
      WHERE c.ticket_hash = $1 AND c.used_at IS NULL AND c.expires_at > now()`, [ticketHash]);
  if (!ch || ch.device_hash !== device.hash) return { error: 'That took too long. Please sign in again.', status: 401 };
  if (!ch.active) return { error: 'Your account has been switched off. Ask your company’s admin to switch it back on.', status: 403 };
  const closed = await blocked(ch.companyId);
  if (closed) return closed;
  const clean = String(code ?? '').replace(/\D/g, '');
  if (clean.length !== 6 || sha(`${ticket}:${clean}`) !== ch.code_hash) {
    const { rows: [t] } = await query('UPDATE device_challenges SET tries = tries + 1 WHERE ticket_hash = $1 RETURNING tries', [ticketHash]);
    if (t.tries >= MAX_TRIES) {
      await query('UPDATE device_challenges SET used_at = now() WHERE ticket_hash = $1', [ticketHash]);
      return { error: 'Too many wrong codes. Please sign in again.', status: 401 };
    }
    return { error: `That code isn’t right. Check the newest email from TAG CRM (${MAX_TRIES - t.tries} tries left).`, status: 400 };
  }
  const user = { id: ch.user_id, name: ch.name, email: ch.email, companyId: ch.companyId };
  const result = await transaction(async q => {
    const { rowCount } = await q('UPDATE device_challenges SET used_at = now() WHERE ticket_hash = $1 AND used_at IS NULL', [ticketHash]);
    if (!rowCount) return { error: 'Please sign in again.', status: 401 };
    return replaceDevice(q, ch.user_id, ch.kind, device);
  });
  if (result.error) return result;
  await switched({ ...user, role: ch.role }, ch.kind, device, result, request);
  return { ok: true, left: result.left };
}

// Puts this device in place of the person's old phone (or computer), which is signed out. Counts as one change.
async function replaceDevice(q, userId, kind, device) {
  await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
  const { left } = await switchAllowance(userId, kind, q);
  if (left === 0) return { error: `This account has already changed ${kind} ${MAX_SWITCHES} times in the last ${WINDOW_DAYS} days.`, status: 403 };
  const { rows: [old] } = await q('DELETE FROM user_devices WHERE user_id = $1 AND kind = $2 RETURNING user_agent', [userId, kind]);
  const { rows: [d] } = await q('INSERT INTO user_devices (user_id, kind, device_hash, user_agent, ip) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [userId, kind, device.hash, device.ua || null, device.ip]);
  await q(`INSERT INTO device_events (user_id, kind, event, user_agent) VALUES ($1, $2, 'switch', $3)`, [userId, kind, device.ua || null]);
  return { deviceId: d.id, old: old ? deviceLabel(old.user_agent) : null, left: left - 1 };
}

async function switched(user, kind, device, result, request) {
  await startSession(user.id, result.deviceId);
  audit(user, 'auth.device_change', `New ${kind}: ${deviceLabel(device.ua)}${result.old ? ` (replaced ${result.old})` : ''}. ${result.left} change${result.left === 1 ? '' : 's'} left this month.`);
  if (user.role !== 'owner') tellOwners(user, kind, device, result, request).catch(() => {});
}

// Owners hear when a teammate's login moves to another phone or computer (a sign of a shared password).
async function tellOwners(user, kind, device, result, request) {
  const { rows } = await query(`SELECT email, name FROM users WHERE company_id = $1 AND role = 'owner' AND active`, [user.companyId]);
  const base = emailLinkBase(request);
  if (!base) return;
  for (const owner of rows) {
    const { html, text } = buttonEmail({
      heading: `${user.name} signed in on a new ${kind}`,
      intro: `${user.name} (${user.email}) is now using TAG CRM on ${deviceLabel(device.ua)}${result.old ? ` instead of ${result.old}` : ''}. `
        + `Each login works on one phone and one computer. They can change ${kind} ${result.left} more time${result.left === 1 ? '' : 's'} in the next ${WINDOW_DAYS} days.`,
      button: 'See the team', url: `${base}/team`,
      outro: 'If you didn’t expect this, their password may be shared with someone else. You can sign them out from the Team page.',
    });
    await sendEmail({ to: owner.email, subject: `${user.name} signed in on a new ${kind}`, html, text });
  }
}

// Asks for a fresh code (at most MAX_SENDS emails per attempt).
export async function resendCode(ticket) {
  if (typeof ticket !== 'string' || ticket.length < 20 || ticket.length > 100) return { error: 'Please sign in again.', status: 401 };
  const device = await thisDevice();
  const ticketHash = sha(ticket);
  const { rows: [ch] } = await query(
    `SELECT c.*, u.name, u.email FROM device_challenges c JOIN users u ON u.id = c.user_id
      WHERE c.ticket_hash = $1 AND c.used_at IS NULL AND c.expires_at > now()`, [ticketHash]);
  if (!ch || ch.device_hash !== device.hash) return { error: 'That took too long. Please sign in again.', status: 401 };
  if (ch.sends >= MAX_SENDS) return { error: 'We’ve sent the code 3 times. Check your spam folder, or sign in again later.', status: 429 };
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  await query(`UPDATE device_challenges SET code_hash = $2, sends = sends + 1, tries = 0, expires_at = $3 WHERE ticket_hash = $1`,
    [ticketHash, sha(`${ticket}:${code}`), new Date(Date.now() + CODE_MINUTES * 6e4)]);
  const { rows: [known] } = await query('SELECT user_agent AS ua FROM user_devices WHERE user_id = $1 AND kind = $2', [ch.user_id, ch.kind]);
  return (await sendCode({ name: ch.name, email: ch.email }, code, device, known ?? null)) ? { ok: true } : NOT_SENT;
}

// A person's phone and computer, and how many changes they have left.
export async function devicesOf(userId, currentDeviceId = null) {
  const { rows } = await query(
    `SELECT id, kind, user_agent AS ua, created_at AS "createdAt", last_seen_at AS "lastSeenAt",
            (SELECT max(s.last_seen_at) FROM sessions s WHERE s.device_id = d.id AND s.expires_at > now()) AS "activeAt"
       FROM user_devices d WHERE user_id = $1 ORDER BY kind DESC`, [userId]);
  const allowance = {};
  for (const kind of ['phone', 'computer']) allowance[kind] = await switchAllowance(userId, kind);
  return {
    devices: rows.map(d => ({
      id: d.id, kind: d.kind, label: deviceLabel(d.ua), createdAt: d.createdAt,
      lastSeenAt: d.activeAt && new Date(d.activeAt) > new Date(d.lastSeenAt) ? d.activeAt : d.lastSeenAt,
      signedIn: Boolean(d.activeAt), current: d.id === currentDeviceId,
    })),
    allowance, limit: MAX_SWITCHES, windowDays: WINDOW_DAYS,
  };
}

// Removes a device: it's signed out at once and can't sign in again without a new emailed code.
export async function removeDevice(userId, deviceId) {
  return transaction(async q => {
    const { rows: [d] } = await q('DELETE FROM user_devices WHERE id = $1 AND user_id = $2 RETURNING kind, user_agent', [deviceId, userId]);
    if (!d) return null;
    await q(`INSERT INTO device_events (user_id, kind, event, user_agent) VALUES ($1, $2, 'removed', $3)`, [userId, d.kind, d.user_agent]);
    return { kind: d.kind, label: deviceLabel(d.user_agent) };
  });
}
