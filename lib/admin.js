import 'server-only';
import { randomUUID } from 'node:crypto';
import { stat, statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { query, transaction } from './db';
import { PAID_PLANS, PLANS, PLAN_NAMES, SUPPORT_EMAIL, periodText } from './plans';
import { audit, ipNow } from './audit';
import { applyPayment, gateway, razorpayConfigured, testCheckoutAllowed } from './billing';
import { autopayOn, cashfreeConfigured, cashfreeSandbox } from './cashfree';
import { cancelAutopay } from './autopay';
import { aiConfigured, aiName } from './ai';
import { emailConfigured, leadEmailConfigured } from './email';
import { googleReady } from './google';
import { reassignWork } from './team';
import { everyMinute } from './scheduler';
import { validEmail } from './auth';
import { mobileNumber } from './phone';
import { isMainEmail, mainEmails } from './platform';
import { PAID_BY, isDay } from './admin-kinds';
import { isId } from './sales';
import { sendResetEmail, sendVerifyEmail } from './tokens';

// What the admin panel (/admin) can change. The numbers it shows are in lib/admin-stats.js.
// Every change is written to admin_log (kept for good) and, unless it is private, to the customer's own activity log as
// "TAG CRM support". Each action answers { ok, message } or { error, status }.
const no = (error, status = 400) => ({ error, status });
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const SUPPORT = companyId => ({ companyId, id: null, name: 'TAG CRM support' });
const dayText = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const todayIst = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
export const planName = plan => (plan === 'trial' ? 'Free trial' : PLANS[plan]?.name ?? plan);

export async function adminLog(admin, action, detail = '', company = null) {
  try {
    await query('INSERT INTO admin_log (user_id, user_name, action, detail, company_id, company_name, ip) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [admin.id, admin.name, action, String(detail).slice(0, 1000), company?.id ?? null, company?.name ?? '', await ipNow()]);
  } catch (e) { console.error('admin log', e); }
}

// ---------- companies ----------
// ours: a main admin works here, so it can never be blocked or deleted from the panel.
export async function companyRow(id) {
  if (!isId(id)) return null;
  const { rows: [c] } = await query(
    `SELECT c.id, c.name, c.plan, c.seats, c.plan_expires_at AS ends, c.blocked_at AS "blockedAt", c.automations_on AS automation,
            (SELECT count(*)::int FROM users u WHERE u.company_id = c.id AND u.active) AS people, EXISTS (SELECT 1 FROM mandates m WHERE m.company_id = c.id AND m.status = 'active') AS autopay,
            EXISTS (SELECT 1 FROM users u WHERE u.company_id = c.id AND lower(u.email) = ANY($2::text[])) AS ours
       FROM companies c WHERE c.id = $1`, [id, mainEmails()]);
  return c ?? null;
}

// The number of users for a plan, or { error }. No plan may be smaller than the team they already have.
function seatsFor(company, plan, value) {
  const seats = plan === 'calling' ? 1 : Math.round(Number(value));
  if (!Number.isFinite(seats) || seats < 1 || seats > 500) return no('Enter the number of users (1 to 500).');
  if (seats < company.people) return no(`They have ${plural(company.people, 'person', 'people')} using it. ${plan === 'calling' ? `${PLAN_NAMES.calling} is for one person` : `Choose at least ${company.people} users`}, or switch some logins off first.`);
  return { seats };
}

const companyActions = {
  // More days, on top of what they still have.
  async extend(admin, c, { days }) {
    const n = Math.round(Number(days));
    if (!(n >= 1 && n <= 366)) return no('Enter 1 to 366 days.');
    const { rows: [r] } = await query(
      `UPDATE companies SET plan_expires_at = GREATEST(plan_expires_at, now()) + make_interval(days => $2), trial_started_at = COALESCE(trial_started_at, now()) WHERE id = $1 RETURNING plan_expires_at AS ends`, [c.id, n]);
    return { support: 'plan', detail: `${plural(n, 'day')} added, until ${dayText(r.ends)}`, message: `${plural(n, 'day')} added. It now ends on ${dayText(r.ends)}.` };
  },

  async plan(admin, c, { plan, seats, until }) {
    if (plan !== 'trial' && !Object.hasOwn(PLANS, plan ?? '')) return no('Choose a plan.');
    if (c.autopay) return no('Auto-pay is on for this company, so its next payment would change the plan back. Cancel auto-pay first.', 409);
    const s = seatsFor(c, plan, seats);
    if (s.error) return s;
    const today = todayIst();
    if (!isDay(until) || until < today || until > `${Number(today.slice(0, 4)) + 5}${today.slice(4)}`) return no('Choose the last day of the plan: today or later.');
    await query(
      `UPDATE companies SET plan = $2, seats = $3, plan_expires_at = (($4::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') - interval '1 minute', grace_until = NULL, trial_started_at = COALESCE(trial_started_at, now()) WHERE id = $1`,
      [c.id, plan, s.seats, until]);
    return { support: 'plan', detail: `${planName(plan)}, ${plural(s.seats, 'user')}, until ${dayText(until)}`, message: `Saved: ${planName(plan)}, ${plural(s.seats, 'user')}, until ${dayText(until)}.` };
  },

  async end(admin, c) {
    if (c.autopay) return no('Auto-pay is on for this company. Cancel auto-pay first.', 409);
    if (new Date(c.ends) < new Date()) return no('Their plan has already ended.');
    await query('UPDATE companies SET plan_expires_at = now(), grace_until = NULL WHERE id = $1', [c.id]);
    return { support: 'plan', detail: 'Plan ended', message: 'The plan has ended. They can still sign in, see their leads and buy a plan.' };
  },

  // Money that came by bank transfer, UPI, cash or cheque. Starts or renews the plan like an online payment, and emails the owner.
  async payment(admin, c, { plan, seats, period, amount, how, reference, day, key }) {
    if (!Object.hasOwn(PLANS, plan ?? '')) return no('Choose the plan they paid for.');
    if (period !== 'month' && period !== 'year') return no('Choose how long they paid for.');
    if (c.autopay) return no('Auto-pay is on for this company, so they would pay twice. Cancel auto-pay first.', 409);
    const s = seatsFor(c, plan, seats);
    if (s.error) return s;
    const rupees = Number(amount);
    if (!(rupees >= 1 && rupees <= 5e6)) return no('Enter the amount you received, in rupees.');
    if (!PAID_BY.includes(how)) return no('Choose how they paid.');
    const today = todayIst();
    if (!isDay(day) || day > today || Date.parse(today) - Date.parse(day) > 366 * 864e5) return no('Choose the day you received the money: today or earlier.');
    const { rows: [owner] } = await query(`SELECT id FROM users WHERE company_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1`, [c.id]);
    const order = 'manual_' + (isId(key) ? key : randomUUID()), ref = [how, String(reference ?? '').trim().slice(0, 80)].filter(Boolean).join(': ');
    // The same form sent twice (a double tap) counts once: the key is made when the form opens.
    await query(
      `INSERT INTO payments (company_id, user_id, provider, provider_order_id, plan, seats, period, amount_paise) VALUES ($1, $2, 'manual', $3, $4, $5, $6, $7) ON CONFLICT (provider_order_id) DO NOTHING`,
      [c.id, owner?.id ?? null, order, plan, s.seats, period, Math.round(rupees * 100)]);
    if (!(await applyPayment(order, ref, 'manual')).applied) return { message: 'This payment is already saved.' };
    if (day < today) await query(`UPDATE payments SET paid_at = ($2::date + time '12:00') AT TIME ZONE 'Asia/Kolkata' WHERE provider_order_id = $1`, [order, day]);
    const what = `₹${rupees.toLocaleString('en-IN')} by ${ref} for ${planName(plan)}, ${plural(s.seats, 'user')}, ${periodText(period)}`;
    return { detail: `Payment saved: ${what}`, message: `Payment saved and the plan is on. We emailed them a receipt.` };
  },

  async automation(admin, c, { on }) {
    await query('UPDATE companies SET automations_on = $2 WHERE id = $1', [c.id, on === true]);
    return { support: 'plan', detail: `Automation switched ${on === true ? 'on' : 'off'}`, message: `Automation is ${on === true ? 'on' : 'off'} for them.` };
  },

  async autopay_off(admin, c) {
    if (!c.autopay) return no('Auto-pay is not on.');
    const r = await cancelAutopay(SUPPORT(c.id), { support: true });
    if (r.error) return no(r.error, 502);
    return { detail: 'Auto-pay cancelled', message: r.late ? 'Auto-pay is cancelled. One payment the bank had already begun may still arrive.' : 'Auto-pay is cancelled and nothing more is taken.' };
  },

  // Only for us; the customer never sees it.
  async note(admin, c, { note }) {
    await query('UPDATE companies SET admin_note = $2 WHERE id = $1', [c.id, String(note ?? '').trim().slice(0, 3000)]);
    return { detail: 'Note changed', message: 'Note saved.' };
  },

  // Nobody there can sign in, their public pages close and nothing is sent for them. Leads that arrive are still kept.
  async block(admin, c, { reason }) {
    if (c.ours || c.id === admin.companyId) return no('This is your own company, so it can’t be blocked.', 403);
    if (c.blockedAt) return no('This company is already blocked.');
    const why = String(reason ?? '').trim().slice(0, 300);
    await transaction(async q => {
      await q('UPDATE companies SET blocked_at = now(), blocked_reason = $2 WHERE id = $1', [c.id, why]);
      await q('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE company_id = $1)', [c.id]);
    });
    let left = '';
    if (c.autopay) {
      const r = await cancelAutopay(SUPPORT(c.id), { support: true }).catch(e => ({ error: e.message }));
      if (r.error) left = ' But auto-pay could not be cancelled just now: press “Cancel auto-pay” again in a minute.';
    }
    return { support: 'account', shown: 'Account blocked', detail: `Blocked${why ? `: ${why}` : ''}${left ? ' (auto-pay not cancelled yet)' : ''}`, message: `${c.name} is blocked and everyone there is signed out.${left}` };
  },

  async unblock(admin, c) {
    if (!c.blockedAt) return no('This company is not blocked.');
    await query(`UPDATE companies SET blocked_at = NULL, blocked_reason = '' WHERE id = $1`, [c.id]);
    return { support: 'account', detail: 'Account open again', message: `${c.name} can sign in again.` };
  },
};

export async function changeCompany(admin, id, action, body) {
  const c = await companyRow(id);
  if (!c) return no('Company not found.', 404);
  if (!Object.hasOwn(companyActions, action ?? '')) return no('Unknown action.');
  const r = await companyActions[action](admin, c, body);
  if (r.error || !r.detail) return r.error ? r : { ok: true, message: r.message };
  await adminLog(admin, `company.${action}`, r.detail, c);
  if (r.support) await audit(SUPPORT(c.id), `support.${r.support}`, r.shown ?? r.detail);
  return { ok: true, message: r.message };
}

// For good: the company, its people and everything they saved. What the law asks us to keep about money received stays.
export async function deleteCompany(admin, id, typed) {
  if (admin.platform !== 'main') return no('Only the main admin can delete a company.', 403);
  const c = await companyRow(id);
  if (!c) return no('Company not found.', 404);
  if (c.ours || c.id === admin.companyId) return no('This is your own company, so it can’t be deleted.', 403);
  if (!c.blockedAt) return no('Block the company first. Delete it only when you are sure.', 409);
  if (c.autopay) return no('Auto-pay is still on. Cancel auto-pay first.', 409);
  if (String(typed ?? '').trim() !== c.name.trim()) return no('Type the company’s name exactly as it is shown.');
  const { rows: [had] } = await query('SELECT (SELECT count(*)::int FROM users WHERE company_id = $1) AS people, (SELECT count(*)::int FROM leads WHERE company_id = $1) AS leads', [c.id]);
  await transaction(async q => {
    await q(
      `INSERT INTO payments_kept (id, company_name, provider, provider_order_id, provider_payment_id, plan, seats, period, amount_paise, paid_at, via)
       SELECT id, $2, provider, provider_order_id, provider_payment_id, plan, seats, period, amount_paise, paid_at, via FROM payments WHERE company_id = $1 AND status = 'paid' AND paid_at IS NOT NULL ON CONFLICT (id) DO NOTHING`, [c.id, c.name]);
    await q('DELETE FROM companies WHERE id = $1 AND blocked_at IS NOT NULL', [c.id]);
  });
  await adminLog(admin, 'company.delete', `Deleted for good, with ${plural(had.people, 'login')} and ${plural(had.leads, 'lead')}`, c);
  return { ok: true, message: `${c.name} is deleted.` };
}

// ---------- people ----------
async function personRow(id) {
  if (!isId(id)) return null;
  const { rows: [p] } = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.active, (u.email_verified_at IS NOT NULL) AS verified, (u.google_sub IS NOT NULL) AS google, (u.totp_enabled_at IS NOT NULL) AS "twoFactor", u.platform_admin AS helper,
            c.id AS "companyId", c.name AS company, c.seats, c.plan FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = $1`, [id]);
  return p ? { ...p, main: isMainEmail(p.email) } : null;
}

const personActions = {
  async signout(admin, p) {
    const { rows } = await query('DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2 RETURNING id', [p.id, admin.sessionId ?? null]);
    return { support: true, detail: `Signed out everywhere: ${p.name}`, message: rows.length ? `${p.name} is signed out everywhere.` : `${p.name} was not signed in anywhere else.` };
  },
  // They changed phone or computer too often and can't sign in on the new one.
  async devices(admin, p) {
    const { rows } = await query(`DELETE FROM device_events WHERE user_id = $1 AND event = 'switch' RETURNING id`, [p.id]);
    return { support: true, detail: `Device changes cleared: ${p.name}`, message: rows.length ? `Done. ${p.name} can change phone and computer 3 times again.` : `${p.name} has not used up any changes.` };
  },
  async twofactor(admin, p) {
    if (!p.twoFactor) return no('They don’t use two-step sign-in.');
    await transaction(async q => {
      await q(`UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, recovery_codes = '[]'::jsonb WHERE id = $1`, [p.id]);
      await q('DELETE FROM sessions WHERE user_id = $1', [p.id]);
    });
    return { support: true, detail: `Two-step sign-in switched off: ${p.name}`, message: `Two-step sign-in is off for ${p.name}. They can sign in with their password.` };
  },
  async reset(admin, p, _, site) {
    if (!p.active) return no('This login is switched off.');
    if (!site) return no('Set APP_URL on the server first, so the link can be made.', 503);
    if (!(await sendResetEmail(p, site)).ok) return no('The email could not be sent. Please try again in a few minutes.', 503);
    return { support: true, detail: `Password reset link emailed: ${p.name}`, message: `Sent. ${p.name} can choose a new password from the link in the email (works for 1 hour).` };
  },
  async verify(admin, p, _, site) {
    if (p.verified) return no('Their email is already confirmed.');
    if (!site) return no('Set APP_URL on the server first, so the link can be made.', 503);
    if (!(await sendVerifyEmail(p, site)).ok) return no('The email could not be sent. Please try again in a few minutes.', 503);
    return { support: true, detail: `Email confirmation sent: ${p.name}`, message: `Sent to ${p.email}. The link works for 3 days.` };
  },
  async off(admin, p) {
    if (p.id === admin.id) return no('You can’t switch yourself off.', 403);
    if (p.role === 'owner') return no('This is the company’s owner. Block the whole company instead.');
    if (!p.active) return no('This login is already off.');
    await reassignWork({ companyId: p.companyId }, p.id, p.id, { leads: false, deals: false, tasks: false });
    await transaction(async q => {
      await q('UPDATE users SET active = false, deactivated_at = now() WHERE id = $1', [p.id]);
      await q('DELETE FROM sessions WHERE user_id = $1', [p.id]);
      await q('UPDATE teams SET manager_id = NULL WHERE manager_id = $1', [p.id]);
    });
    return { support: true, detail: `Login switched off: ${p.name}`, message: `${p.name} can no longer sign in.` };
  },
  async on(admin, p) {
    if (p.active) return no('This login is already on.');
    const ok = await transaction(async q => {
      await q('SELECT id FROM companies WHERE id = $1 FOR UPDATE', [p.companyId]);
      const { rows: [{ n }] } = await q('SELECT count(*)::int AS n FROM users WHERE company_id = $1 AND active', [p.companyId]);
      if (n >= (p.plan === 'calling' ? 1 : p.seats)) return false;
      await q('UPDATE users SET active = true, deactivated_at = NULL WHERE id = $1', [p.id]);
      return true;
    });
    if (!ok) return no('All users in their plan are taken. Add users to the plan first.', 409);
    return { support: true, detail: `Login switched on: ${p.name}`, message: `${p.name} can sign in again.` };
  },
  // Name and phone at any time; the email only while it is not confirmed yet (typed wrong when they joined).
  async edit(admin, p, body, site) {
    const name = String(body.name ?? '').trim().slice(0, 80), email = String(body.email ?? '').trim().toLowerCase(), typed = String(body.phone ?? '').trim();
    if (!name) return no('Enter a name.');
    const phone = typed ? mobileNumber(typed) : null;
    if (typed && !phone) return no('Enter a valid mobile number.');
    const moved = email !== p.email.toLowerCase();
    if (moved) {
      if (!validEmail(email)) return no('Enter a valid email address.');
      if (p.verified) return no('Their email is confirmed, so it can’t be changed here. That keeps accounts safe.', 403);
      if (isMainEmail(email)) return no('This email belongs to the main admin.', 403);
      const { rows } = await query('SELECT 1 FROM users WHERE email = $1 AND id <> $2', [email, p.id]);
      if (rows.length) return no('Another login already uses this email.', 409);
    }
    await transaction(async q => {
      await q('UPDATE users SET name = $2, phone = $3, email = $4 WHERE id = $1', [p.id, name, phone, email]);
      if (moved) await q('DELETE FROM auth_tokens WHERE user_id = $1', [p.id]); // links sent to the wrong address stop working
    });
    if (moved && site) await sendVerifyEmail({ id: p.id, name, email }, site);
    const what = [name !== p.name && `name ${p.name} → ${name}`, moved && `email ${p.email} → ${email}`, (phone ?? '') !== (p.phone ?? '') && 'phone'].filter(Boolean).join(', ');
    return what ? { support: true, detail: `Details corrected for ${name}: ${what}`, message: moved ? `Saved. We sent a link to ${email} to confirm it.` : 'Saved.' } : { message: 'Nothing was changed.' };
  },
  // Lets someone else open this panel. They need a confirmed email and two-step sign-in, and lose access if they switch it off.
  async helper(admin, p, { on }) {
    if (admin.platform !== 'main') return no('Only the main admin can choose who opens this panel.', 403);
    if (p.main) return no('This is the main admin, who always has access.');
    if (on === true && !(p.active && p.verified && p.twoFactor)) return no('They first need to confirm their email and switch on two-step sign-in (their Settings → Security).', 409);
    await query('UPDATE users SET platform_admin = $2 WHERE id = $1', [p.id, on === true]);
    return { detail: `${on === true ? 'Can now open' : 'Can no longer open'} the admin panel: ${p.name}`, message: on === true ? `${p.name} can now open this panel.` : `${p.name} can no longer open this panel.` };
  },
};

export async function changePerson(admin, id, action, body, site) {
  const p = await personRow(id);
  if (!p) return no('Person not found.', 404);
  if (!Object.hasOwn(personActions, action ?? '')) return no('Unknown action.');
  if (p.id !== admin.id && (p.main || p.helper) && admin.platform !== 'main') return no('Only the main admin can change this login.', 403);
  const r = await personActions[action](admin, p, body, site);
  if (r.error || !r.detail) return r.error ? r : { ok: true, message: r.message };
  await adminLog(admin, `person.${action}`, r.detail, { id: p.companyId, name: p.company });
  if (r.support) await audit(SUPPORT(p.companyId), 'support.access', r.detail, p.id);
  return { ok: true, message: r.message };
}

// ---------- the panel itself ----------
// Everyone who can open it: the main admin's emails (with their own login, if they have one) and the helpers.
export async function helpers() {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, c.name AS company, (u.totp_enabled_at IS NOT NULL) AS "twoFactor", (u.email_verified_at IS NOT NULL) AS verified, u.platform_admin AS helper
       FROM users u JOIN companies c ON c.id = u.company_id WHERE u.platform_admin OR lower(u.email) = ANY($1::text[]) ORDER BY u.platform_admin, u.name`, [mainEmails()]);
  const people = rows.map(r => ({ ...r, main: isMainEmail(r.email) }));
  return [...mainEmails().filter(e => !people.some(p => p.email.toLowerCase() === e)).map(email => ({ id: null, email, main: true })), ...people];
}

export async function adminActions({ companyId = null, limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT id, user_name AS "userName", action, detail, company_id AS "companyId", company_name AS company, created_at AS "createdAt", EXISTS (SELECT 1 FROM companies c WHERE c.id = admin_log.company_id) AS "there"
       FROM admin_log WHERE $1::uuid IS NULL OR company_id = $1 ORDER BY id DESC LIMIT $2`, [companyId, limit]);
  return rows.map(r => ({ ...r, id: Number(r.id) }));
}

// How the server and the services it uses are doing. ok: true (fine), false (needs a look) or null (simply not in use).
export async function system() {
  const at = Date.now();
  const { rows: [db] } = await query(
    `SELECT pg_database_size(current_database())::float8 AS size, split_part(version(), ' ', 2) AS version,
            (SELECT count(*)::int FROM sessions WHERE expires_at > now()) AS "signedIn", (SELECT count(*)::int FROM payments WHERE status = 'created' AND mandate_id IS NOT NULL) AS scheduled`);
  const ms = Date.now() - at;
  const [disk, built] = await Promise.all([statfs(process.cwd()).catch(() => null), stat(path.join(process.cwd(), '.next', 'BUILD_ID')).catch(() => null)]);
  const tick = globalThis.__tagTickAt ?? null, up = process.uptime();
  const freeDisk = disk && disk.bavail * disk.bsize, allDisk = disk && disk.blocks * disk.bsize;
  const pay = gateway(), test = pay === 'cashfree' ? cashfreeSandbox() : pay === 'razorpay' ? /_test_/.test(process.env.RAZORPAY_KEY_ID ?? '') : false;
  return {
    checks: [
      { label: 'Database', ok: ms < 1000, text: `Answers in ${ms} ms. ${(db.size / 1048576).toFixed(1)} MB used. Postgres ${db.version}.` },
      { label: 'Disk space', ok: freeDisk === null ? null : freeDisk > 2 * 1073741824, text: freeDisk === null ? 'Not known on this server.' : `${(freeDisk / 1073741824).toFixed(1)} GB free of ${(allDisk / 1073741824).toFixed(0)} GB.` },
      { label: 'Regular work', ok: tick ? Date.now() - tick < 10 * 6e4 : up < 600 ? null : false, text: `Reminders, automations and payment checks. ${tick ? `Last run ${new Date(tick).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : 'Not run since the server started'}${everyMinute() ? ', every minute by the server.' : ', while someone has the CRM open.'}` },
      { label: 'Email', ok: emailConfigured(), text: emailConfigured() ? `Codes, resets and receipts go out${leadEmailConfigured() ? '.' : ' from your mailbox.'}` : 'Not set up: sign-in codes and resets are not sent.' },
      { label: 'Payments', ok: pay ? !test : null, text: pay ? `${pay === 'cashfree' ? 'Cashfree' : 'Razorpay'}, ${test ? 'TEST mode: no real money is taken' : 'live'}.${cashfreeConfigured() && razorpayConfigured() ? ' Razorpay is also set up.' : ''}` : testCheckoutAllowed() ? 'No payment company is set up. The practice checkout is on.' : 'No payment company is set up.' },
      { label: 'Auto-pay', ok: autopayOn() ? true : null, text: autopayOn() ? `On. ${plural(db.scheduled, 'payment')} waiting at the bank.` : 'Off. The free trial starts without it.' },
      { label: 'Continue with Google', ok: googleReady() ? true : null, text: googleReady() ? 'On.' : 'Not set up.' },
      { label: 'AI answers', ok: aiConfigured() ? true : null, text: aiConfigured() ? `On (${aiName() === 'claude' ? 'Claude' : 'Gemini'}).` : 'No AI key. Scores, briefs and tidy notes use the built-in rules.' },
      { label: 'Memory', ok: os.freemem() / os.totalmem() > 0.05 || os.platform() === 'darwin' ? true : false, text: `The CRM uses ${Math.round(process.memoryUsage().rss / 1048576)} MB. The server has ${(os.totalmem() / 1073741824).toFixed(1)} GB.` },
    ],
    facts: { signedIn: db.signedIn, startedAt: new Date(Date.now() - up * 1000).toISOString(), builtAt: built?.mtime ?? null, node: process.version, support: SUPPORT_EMAIL, plans: PAID_PLANS.length },
  };
}
