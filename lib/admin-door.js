import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { currentUser, hashPassword, validPassword, verifyPassword } from './auth';
import { query, transaction } from './db';
import { deviceLabel, maskEmail } from './devices';
import { codeEmail, sendEmail } from './email';
import { isMainEmail, mainEmails } from './platform';
import { limited } from './tokens';

// The door of the admin panel (/admin): the panel's own password, then an OTP emailed to the main admin. Nothing else.
// The password is chosen on that page, the first time or after forgetting it. It is saved only once the OTP sent to
// ADMIN_EMAILS was typed in, so nobody else can choose it. Helpers come in with their own login instead (lib/platform.js).
const COOKIE = 'tag_admin';
const OPEN_HOURS = 12; // how long the panel stays open in a browser
const CODE_MINUTES = 10;
const MAX_TRIES = 5; // wrong OTPs, then the password again
const MAX_SENDS = 3;

const sha = value => createHash('sha256').update(value).digest('hex');
const myToken = async () => (await cookies()).get(COOKIE)?.value || null;
const keepToken = async (token, minutes) => (await cookies()).set(COOKIE, token, {
  httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: minutes * 60, // not a date: the clock of their computer may be wrong
});

const AGAIN = { error: 'That took too long. Please start again.', status: 401 };
const NOT_SENT = { error: 'We could not email your OTP right now. Please try again in a few minutes.', status: 503 };

// A main admin, with the id, name and company of their own TAG CRM login if they have one.
async function mainAdmin(email) {
  const { rows: [login] } = await query('SELECT id, name, company_id AS "companyId" FROM users WHERE lower(email) = $1 AND active', [email]);
  return { id: null, companyId: null, name: 'Main admin', ...login, email, platform: 'main' };
}

// The person using the admin panel, or null.
export async function currentAdmin() {
  const token = await myToken();
  const { rows: [open] } = token ? await query('SELECT email FROM admin_sessions WHERE token_hash = $1 AND opened_at IS NOT NULL AND expires_at > now()', [sha(token)]) : { rows: [] };
  if (open && isMainEmail(open.email)) return mainAdmin(open.email);
  const user = await currentUser();
  return user?.platform === 'helper' ? user : null;
}

// What the door shows. first: no password was chosen yet. sent: an OTP is on its way to this browser. helpers: there are some.
export async function doorNow() {
  const token = await myToken();
  const { rows: [now] } = await query(
    `SELECT NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'admin_password') AS first, EXISTS (SELECT 1 FROM users WHERE platform_admin AND active) AS helpers,
            (SELECT json_build_object('fresh', new_password IS NOT NULL) FROM admin_sessions WHERE token_hash = $1 AND opened_at IS NULL AND expires_at > now()) AS sent`, [token ? sha(token) : '']);
  return { ...now, sent: now.sent && { to: sentTo(now.sent.fresh) } };
}

// Where the OTP went, partly hidden. Only for someone who knew the password.
const sentTo = fresh => (fresh ? null : mainEmails().map(maskEmail).join(' and '));

// Emails every main admin an OTP of their own, so the one typed in also says who it is. Null when no email went out.
async function sendCodes(token, fresh) {
  const device = deviceLabel((await headers()).get('user-agent'));
  const codes = {};
  let test;
  await Promise.all(mainEmails().map(async email => {
    const code = String(randomInt(0, 1e6)).padStart(6, '0');
    const { html, text } = codeEmail({
      heading: 'Your admin panel OTP', code,
      intro: `Your OTP is ${code}. It ${fresh ? 'saves your new admin password and opens' : 'opens'} the TAG CRM admin panel, and works for ${CODE_MINUTES} minutes. Asked for on ${device}.`,
      outro: 'Never tell this OTP to anyone. ' + (fresh ? 'If this wasn’t you, ignore this email: nothing changes without the OTP.'
        : 'If this wasn’t you, someone knows your admin password: open the admin panel and press “Forgot password?” to choose a new one.'),
    });
    const sent = await sendEmail({ to: email, subject: `${code} is your OTP for the TAG CRM admin panel`, html, text });
    if (sent.ok) codes[email] = sha(`${token}:${code}`);
    // On a computer without email (npm run dev only) the page shows the OTP itself.
    if (sent.logged && process.env.NODE_ENV === 'development') test = code;
  }));
  return Object.keys(codes).length ? { codes: JSON.stringify(codes), test } : null;
}

// Step 1: the right password sends the OTP. fresh: a new password instead, because none was chosen yet or it was forgotten.
export async function enterPassword(password, fresh, ip) {
  const { rows: [saved] } = await query(`SELECT value->>'hash' AS hash FROM app_settings WHERE key = 'admin_password'`);
  if (fresh) {
    if (!validPassword(password)) return { error: 'Use at least 8 characters.', status: 400 };
    // Anyone can ask for this, so there are few tries a day. The ordinary way in keeps working meanwhile.
    if (limited('door-new:' + ip, 4, 60) || limited('door-new', 10, 24 * 60)) return { error: 'Too many tries. Please try again later.', status: 429 };
  } else if (!saved || typeof password !== 'string' || !(await verifyPassword(password, saved.hash))) {
    return { error: 'That password is not right.', status: 400 };
  } else if (limited('door-otp', 12, 60)) return { error: 'Too many OTPs were sent. Please wait an hour.', status: 429 };
  const before = await myToken(), token = randomBytes(32).toString('base64url');
  await query('DELETE FROM admin_sessions WHERE expires_at < now() OR token_hash = $1', [before ? sha(before) : '']);
  const sent = await sendCodes(token, fresh);
  if (!sent) return NOT_SENT;
  await query('INSERT INTO admin_sessions (token_hash, codes, new_password, expires_at) VALUES ($1, $2::jsonb, $3, now() + make_interval(mins => $4))',
    [sha(token), sent.codes, fresh ? await hashPassword(password) : null, CODE_MINUTES]);
  await keepToken(token, CODE_MINUTES);
  return { to: sentTo(fresh), test: sent.test };
}

// Step 2: the right OTP opens the panel in this browser. A new password counts from now on, and closes the panel everywhere else.
export async function enterCode(typed) {
  const token = await myToken(), code = String(typed ?? '').replace(/\D/g, '');
  if (!token) return AGAIN;
  if (code.length !== 6) return { error: 'Type the 6 digits of the OTP.', status: 400 };
  // The try is counted first, so many at the same moment don't get more of them.
  const { rows: [row] } = await query(
    `UPDATE admin_sessions SET tries = tries + 1 WHERE token_hash = $1 AND opened_at IS NULL AND expires_at > now() AND tries < $2 RETURNING codes, tries, new_password AS chosen`, [sha(token), MAX_TRIES]);
  if (!row) return AGAIN;
  const email = Object.keys(row.codes).find(e => row.codes[e] === sha(`${token}:${code}`));
  if (!email || !isMainEmail(email)) {
    const left = MAX_TRIES - row.tries;
    if (left > 0) return { error: `That OTP is not right. You have ${left} ${left === 1 ? 'try' : 'tries'} left.`, status: 400 };
    await query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha(token)]);
    return { error: 'Too many wrong tries. Please start again.', status: 401 };
  }
  const open = randomBytes(32).toString('base64url');
  const opened = await transaction(async q => {
    const { rowCount } = await q(
      `UPDATE admin_sessions SET token_hash = $2, email = $3, codes = '{}'::jsonb, new_password = NULL, opened_at = now(), expires_at = now() + make_interval(hours => $4) WHERE token_hash = $1 AND opened_at IS NULL`,
      [sha(token), sha(open), email, OPEN_HOURS]);
    if (rowCount && row.chosen) {
      await q(`INSERT INTO app_settings (key, value) VALUES ('admin_password', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify({ hash: row.chosen })]);
      await q('DELETE FROM admin_sessions WHERE token_hash <> $1', [sha(open)]);
    }
    return rowCount > 0;
  });
  if (!opened) return AGAIN;
  await keepToken(open, OPEN_HOURS * 60);
  return { admin: await mainAdmin(email), chosen: Boolean(row.chosen) };
}

// A new OTP in place of the last one. The wrong tries so far still count.
export async function sendAgain() {
  const token = await myToken();
  const { rows: [row] } = await query('SELECT sends, new_password IS NOT NULL AS fresh FROM admin_sessions WHERE token_hash = $1 AND opened_at IS NULL AND expires_at > now()', [token ? sha(token) : '']);
  if (!row) return AGAIN;
  const { rowCount } = await query('UPDATE admin_sessions SET sends = sends + 1 WHERE token_hash = $1 AND sends < $2', [sha(token), MAX_SENDS]);
  if (!rowCount) return { error: `We sent it ${MAX_SENDS} times. Look in your spam folder, or start again later.`, status: 429 };
  const sent = await sendCodes(token, row.fresh);
  if (!sent) return NOT_SENT;
  await query('UPDATE admin_sessions SET codes = $2::jsonb, expires_at = now() + make_interval(mins => $3) WHERE token_hash = $1 AND opened_at IS NULL', [sha(token), sent.codes, CODE_MINUTES]);
  await keepToken(token, CODE_MINUTES);
  return { to: sentTo(row.fresh), test: sent.test };
}

// Closes the panel in this browser, or forgets the OTP that is on its way.
export async function leave() {
  const token = await myToken();
  if (!token) return;
  await query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha(token)]);
  (await cookies()).delete(COOKIE);
}
