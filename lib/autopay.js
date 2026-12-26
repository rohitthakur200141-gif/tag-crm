import 'server-only';
import { randomUUID } from 'node:crypto';
import { query, transaction } from './db';
import { AUTOPAY_MAX_RUPEES, AUTOPAY_NOTICE_DAYS, PLANS, PLAN_DAYS, TRIAL_DAYS, quote } from './plans';
import { audit } from './audit';
import { applyPayment } from './billing';
import { buttonEmail, sendEmail } from './email';
import { autopayOn, cashfree, cashfreeConfigured, cashfreePhone, cashfreeProvider, cashfreeSandbox } from './cashfree';

// Auto-pay with Cashfree Subscriptions ("on demand": we ask for each payment, Cashfree warns the customer a day ahead).
// 1. The customer approves auto-pay on Cashfree's page (₹1 is checked and refunded). That starts the 5-day trial, or renews a plan.
// 2. AUTOPAY_NOTICE_DAYS before the plan ends we email the amount, the date and how to cancel. No email, no payment.
// 3. The bank takes the money the day after the trial ends (so all 5 days are free), or the day a paid plan ends.
//    The plan then runs for another PLAN_DAYS.
// Cancelling at Cashfree does NOT stop a payment that is already scheduled, so cancel() stops that first.

const DAY = 864e5, IST = 5.5 * 36e5;
const istDay = t => new Date(new Date(t).getTime() + IST).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const later = (...days) => days.sort().at(-1);
const nice = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const rupees = paise => '₹' + (paise / 100).toLocaleString('en-IN');
const isoDay = d => (typeof d === 'string' ? d.slice(0, 10) : new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10));
const sub = ref => `/subscriptions/${encodeURIComponent(ref)}`;
// Statuses that can never be charged again.
const ENDED = ['CANCELLED', 'CUSTOMER_CANCELLED', 'EXPIRED', 'LINK_EXPIRED', 'COMPLETED', 'CARD_EXPIRED'];

// The day the bank takes the next payment: never inside the free trial, and never less than 2 days after our email.
// Banks need a day's notice, and the request must be in before 9 pm.
function chargeDay(expiresAt, trial, remindedAt = new Date()) {
  const now = Date.now();
  return later(addDays(istDay(expiresAt), trial ? 1 : 0), addDays(istDay(now), new Date(now + IST).getUTCHours() >= 20 ? 2 : 1), addDays(istDay(remindedAt), 2));
}

async function company(id) {
  const { rows: [c] } = await query('SELECT id, name, plan, seats, plan_expires_at AS "expiresAt", trial_started_at AS "trialStartedAt", blocked_at AS "blockedAt" FROM companies WHERE id = $1', [id]);
  return c;
}

// What the billing page shows. offer: 'trial' (begin the free trial), 'renew' (switch it on for the current plan) or null.
export async function autopayInfo(user) {
  const { rows: [m] } = await query(`SELECT * FROM mandates WHERE company_id = $1 AND status = 'active'`, [user.companyId]);
  const { rows: [open] } = await query(`SELECT p.due_on FROM payments p JOIN mandates m ON m.id = p.mandate_id WHERE m.company_id = $1 AND p.status = 'created'`, [user.companyId]);
  const { access } = user;
  const now = m && { plan: m.plan, seats: m.seats, amountPaise: m.amount_paise, nextCharge: open ? isoDay(open.due_on) : chargeDay(access.expiresAt, access.plan === 'trial', m.reminded_at && new Date(m.reminded_for ?? 0).getTime() === Date.parse(access.expiresAt) ? m.reminded_at : new Date(Math.max(Date.now(), Date.parse(access.expiresAt) - AUTOPAY_NOTICE_DAYS * DAY))) };
  const renew = access.active && PLANS[access.plan] && quote(access.plan, access.seats, 'month');
  return {
    active: now ?? null,
    offer: m || !autopayOn() ? null : access.notStarted ? 'trial' : renew && renew.rupees <= AUTOPAY_MAX_RUPEES ? 'renew' : null,
  };
}

// Starts an approval. Returns { error, status, needPhone? } or { session, mode }.
export async function startAutopay(user, { plan, seats, phone, site }) {
  if (!autopayOn()) return { error: 'Auto-pay is not available right now.', status: 503 };
  const { access } = user;
  if (access.autopay) return { error: 'Auto-pay is already on.', status: 409 };
  if (!access.notStarted) {
    // Turning it on for a plan they already have. Anyone else pays first, then turns it on.
    if (!access.active || !PLANS[access.plan]) return { error: 'Choose and pay for a plan first. You can turn on auto-pay after that.', status: 409 };
    plan = access.plan; seats = access.seats;
  }
  const price = quote(plan, seats, 'month');
  if (!price) return { error: 'Choose a plan and the number of users.', status: 400 };
  const { rows: [{ users }] } = await query('SELECT count(*)::int AS users FROM users WHERE company_id = $1', [user.companyId]);
  if (price.seats < users) return { error: `Your team has ${users} users. Choose ${PLANS.team.name} with at least ${users} users.`, status: 400 };
  if (price.rupees > AUTOPAY_MAX_RUPEES) return { error: `Banks allow auto-pay up to ₹${AUTOPAY_MAX_RUPEES.toLocaleString('en-IN')}. Choose fewer users to begin, or pay without auto-pay.`, status: 400 };
  const number = cashfreePhone(phone) ?? (phone ? null : cashfreePhone(user.phone));
  if (!number) return { error: phone ? 'Enter a valid mobile number.' : 'Enter your mobile number.', needPhone: true, status: 422 };

  const ref = `tagsub_${randomUUID().replaceAll('-', '')}`;
  let session;
  try {
    session = (await cashfree('/subscriptions', {
      subscription_id: ref,
      customer_details: { customer_name: user.name, customer_email: user.email, customer_phone: number },
      plan_details: { plan_name: `TAG CRM ${PLANS[plan].name}`, plan_type: 'ON_DEMAND', plan_currency: 'INR', plan_max_amount: price.rupees, plan_note: `Every ${PLAN_DAYS} days` },
      authorization_details: { authorization_amount: 1, authorization_amount_refund: true },
      subscription_meta: { return_url: `${site}/api/billing/autopay/return?ref=${ref}` },
      subscription_expiry_time: new Date(Date.now() + 9 * 365 * DAY).toISOString(),
    })).subscription_session_id;
    if (!session) throw new Error('no session');
  } catch (e) {
    console.error('autopay start', e.message);
    return { error: 'Auto-pay could not be started. No money was taken. Please try again in a minute.', status: 502 };
  }
  await query('INSERT INTO mandates (company_id, user_id, provider, provider_ref, plan, seats, amount_paise) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [user.companyId, user.id, cashfreeProvider(), ref, price.plan, price.seats, price.paise]);
  return { session, mode: cashfreeSandbox() ? 'sandbox' : 'production' };
}

// Asks Cashfree how one approval stands and brings our row in line. Safe to call at any time, from anywhere.
// Returns 'active', 'pending', 'failed' (this try didn't work; they can try again) or 'ended'.
export async function syncMandate(ref, companyId = null) {
  const { rows: [m] } = await query('SELECT * FROM mandates WHERE provider_ref = $1 AND ($2::uuid IS NULL OR company_id = $2)', [ref, companyId]);
  if (!m || m.provider !== cashfreeProvider()) return 'ended';
  if (m.status === 'cancelled' || m.status === 'stopped') return 'ended';
  const s = await cashfree(sub(ref));
  if (s.subscription_id !== ref) return 'pending';
  if (ENDED.includes(s.subscription_status)) {
    await endMandate(m, m.status === 'created' ? 'not_approved' : 'customer');
    return 'ended';
  }
  if (m.status === 'active') return 'active';
  if (s.subscription_status !== 'ACTIVE') return s.authorization_details?.authorization_status === 'FAILED' ? 'failed' : 'pending';
  return activate(m);
}

async function activate(m) {
  const result = await transaction(async q => {
    const { rows: [c] } = await q('SELECT trial_started_at FROM companies WHERE id = $1 FOR UPDATE', [m.company_id]);
    const { rows: [now] } = await q('SELECT status FROM mandates WHERE id = $1 FOR UPDATE', [m.id]);
    if (now.status !== 'created') return { already: now.status };
    const { rows: [other] } = await q(`SELECT 1 FROM mandates WHERE company_id = $1 AND status = 'active'`, [m.company_id]);
    if (other) return { duplicate: true };
    await q(`UPDATE mandates SET status = 'active', activated_at = now(), checked_at = now() WHERE id = $1`, [m.id]);
    if (c.trial_started_at) return { started: 'renew' };
    await q(`UPDATE companies SET trial_started_at = now(), plan = 'trial', seats = $2, plan_expires_at = now() + make_interval(days => $3) WHERE id = $1`, [m.company_id, m.seats, TRIAL_DAYS]);
    return { started: 'trial' };
  });
  if (result.already) return result.already === 'active' ? 'active' : 'ended';
  if (result.duplicate) {
    // Approved twice (two tabs). Keep the first and give the second back.
    await cancelAtCashfree(m.provider_ref);
    await query(`UPDATE mandates SET status = 'stopped', end_reason = 'duplicate', ended_at = now() WHERE id = $1`, [m.id]);
    return 'active';
  }
  const c = await company(m.company_id), first = chargeDay(c.expiresAt, c.plan === 'trial'), what = `${PLANS[m.plan].name}, ${m.seats} user${m.seats === 1 ? '' : 's'}`;
  await log(m, 'billing.autopay_on', `${what}, ${rupees(m.amount_paise)} every ${PLAN_DAYS} days`);
  await tell(m, result.started === 'trial' ? `Your ${TRIAL_DAYS}-day free trial has started` : 'Auto-pay is on', {
    intro: result.started === 'trial'
      ? `your free trial is on until ${nice(istDay(c.expiresAt))}. If you keep TAG CRM, ${rupees(m.amount_paise)} (${what}) is taken on ${nice(first)} and then every ${PLAN_DAYS} days.`
      : `your plan will renew by itself. ${rupees(m.amount_paise)} (${what}) is taken on ${nice(first)} and then every ${PLAN_DAYS} days.`,
    button: 'Open Plan & billing',
    outro: `We’ll email you about ${AUTOPAY_NOTICE_DAYS} days before each payment. You can cancel any time in Plan & billing, and nothing more is taken. The ₹1 used to check your bank is refunded.`,
  });
  return 'active';
}

async function cancelAtCashfree(ref) {
  try { await cashfree(sub(ref) + '/manage', { subscription_id: ref, action: 'CANCEL' }); }
  catch (e) {
    // Already over (the customer may have cancelled in their UPI app): that is what we wanted.
    const s = await cashfree(sub(ref)).catch(() => null);
    if (!s || !ENDED.includes(s.subscription_status)) throw e;
  }
}

// Stops a scheduled payment. True when no money can be taken any more.
async function stopCharge(m, p) {
  const path = `${sub(m.provider_ref)}/payments/${encodeURIComponent(p.provider_order_id)}`;
  let status = null;
  try { status = (await cashfree(path + '/manage', { subscription_id: m.provider_ref, payment_id: p.provider_order_id, action: 'CANCEL' })).payment_status; }
  catch (e) {
    if (e.code === 'payment_id_not_found') status = 'CANCELLED';
    else status = (await cashfree(path).catch(() => null))?.payment_status ?? null;
  }
  if (status !== 'CANCELLED' && status !== 'FAILED') return false;
  await query(`UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'created'`, [p.id]);
  return true;
}

const openCharge = async m => (await query(`SELECT * FROM payments WHERE mandate_id = $1 AND status = 'created'`, [m.id])).rows[0];

// The customer's Cancel button. The plan or trial runs to the end of what they already have.
// support: we did it for them in the admin panel, with { companyId } instead of a person.
export async function cancelAutopay(user, { support = false } = {}) {
  const { rows: [m] } = await query(`SELECT * FROM mandates WHERE company_id = $1 AND status = 'active'`, [user.companyId]);
  if (!m) return { ok: true };
  if (!cashfreeConfigured() || m.provider !== cashfreeProvider()) return { error: 'We could not reach your bank approval. Cancel it in your UPI app, or contact us.' };
  const p = await openCharge(m);
  let stopped = true;
  if (p) stopped = await stopCharge(m, p);
  try { await cancelAtCashfree(m.provider_ref); }
  catch (e) { console.error('autopay cancel', e.message); return { error: 'Auto-pay could not be cancelled just now. Please try again in a minute.' }; }
  await endMandate(m, support ? 'support' : 'cancelled', user);
  // A payment the bank had already begun: we keep watching it, and it still buys its days.
  return { ok: true, late: !stopped };
}

// reason: cancelled (our button), customer (their UPI app or bank), support (the admin panel), not_approved, failed, late
async function endMandate(m, reason, by = null) {
  // Whoever ended it, a payment that was already scheduled must not go through.
  if (reason === 'customer') { const p = await openCharge(m); if (p) await stopCharge(m, p); }
  const { rows: [done] } = await query(
    `UPDATE mandates SET status = $2, end_reason = $3, ended_at = now() WHERE id = $1 AND status IN ('created', 'active') RETURNING id`,
    [m.id, ['cancelled', 'customer', 'support'].includes(reason) ? 'cancelled' : 'stopped', reason]);
  if (!done) return;
  if (!await openCharge(m)) await query('UPDATE companies SET grace_until = NULL WHERE id = $1', [m.company_id]);
  if (reason === 'not_approved') return;
  const c = await company(m.company_id), until = c.blockedAt ? '' : new Date(c.expiresAt) > new Date() ? `You can keep using TAG CRM until ${nice(istDay(c.expiresAt))}.` : 'Your leads are safe.';
  await log(m, 'billing.autopay_off', { cancelled: 'Cancelled in Plan & billing', customer: 'Cancelled from the bank or UPI app', support: 'Cancelled by TAG CRM support', failed: 'The payment did not go through', late: 'No payment could be taken in time' }[reason], by);
  if (reason === 'failed' || reason === 'late') await tell(m, 'Your auto-pay payment did not go through', {
    intro: `we could not take ${rupees(m.amount_paise)} for your TAG CRM plan, so auto-pay is now off and we won’t try again. ${until}`,
    button: 'Choose a plan', outro: 'Your leads and history are kept. Pay for a plan to carry on, and turn auto-pay on again if you like.',
  });
  else await tell(m, 'Auto-pay is cancelled', {
    intro: `auto-pay is off, and no more payments will be taken. ${until}`,
    button: 'Open Plan & billing', outro: c.blockedAt ? 'Questions? Reply to this email.' : 'Your leads and history are kept. You can choose a plan again any time.',
  });
}

async function log(m, action, text, by = null) {
  const { rows: [u] } = by && !by.id ? { rows: [{ name: 'TAG CRM support' }] } : await query('SELECT id, name FROM users WHERE id = $1', [by?.id ?? m.user_id]);
  await audit({ companyId: m.company_id, id: u?.id, name: u?.name }, action, text);
}

// Emails whoever set auto-pay up, or the owner if that person has left. False when it could not be sent.
async function tell(m, subject, { intro, button, outro }) {
  const { rows: [u] } = await query(`SELECT name, email FROM users WHERE company_id = $1 AND active AND (id = $2 OR role = 'owner') ORDER BY (id = $2) DESC NULLS LAST LIMIT 1`, [m.company_id, m.user_id]);
  const base = process.env.APP_URL?.replace(/\/+$/, '');
  if (!u || !base) return false;
  const { html, text } = buttonEmail({ heading: subject, intro: `Hi ${u.name.split(' ')[0]}, ${intro}`, button, url: `${base}/billing`, outro });
  return (await sendEmail({ to: u.email, subject, html, text }).catch(() => null))?.ok === true;
}

// ---------- the regular work ----------
// Called every minute by the scheduler. Each part takes only what is due, and one problem never holds up the others.
export async function processAutopay() {
  if (!cashfreeConfigured()) return 0;
  const provider = cashfreeProvider();
  let done = 0;
  const each = async (rows, fn) => { for (const row of rows) try { if (await fn(row)) done++; } catch (e) { console.error('autopay', row.provider_ref ?? row.id, e.message); } };

  // Approvals we haven't heard back on (page closed, slow bank): often at first, then less, for 7 days.
  const { rows: waiting } = await query(
    `UPDATE mandates SET checked_at = now(), checks = checks + 1 WHERE id IN (
       SELECT id FROM mandates WHERE status = 'created' AND provider = $1 AND created_at > now() - interval '7 days'
          AND (checked_at IS NULL OR checked_at < now() - make_interval(mins => LEAST(360, (2 ^ LEAST(checks, 9))::int))) ORDER BY created_at DESC LIMIT 20) RETURNING *`, [provider]);
  await each(waiting, async m => await syncMandate(m.provider_ref) === 'active');

  // Cancelled in their UPI app? Asked twice a day.
  const { rows: daily } = await query(
    `UPDATE mandates SET checked_at = now() WHERE id IN (SELECT id FROM mandates WHERE status = 'active' AND provider = $1 AND checked_at < now() - interval '12 hours' LIMIT 20) RETURNING *`, [provider]);
  await each(daily, m => syncMandate(m.provider_ref).then(() => false));

  // Payments on their way, from the day the bank should take them.
  const { rows: charges } = await query(
    `UPDATE payments SET checked_at = now(), checks = checks + 1 WHERE id IN (
       SELECT id FROM payments WHERE status = 'created' AND mandate_id IS NOT NULL AND provider = $1 AND due_on <= $2::date
          AND (checked_at IS NULL OR checked_at < now() - interval '15 minutes') ORDER BY due_on LIMIT 30) RETURNING *`, [provider + '-auto', istDay(Date.now())]);
  await each(charges, checkCharge);

  // Plans about to end: the email first, then the request to the bank.
  const { rows: ending } = await query(
    `SELECT m.*, c.plan_expires_at AS expires, c.plan AS current FROM mandates m JOIN companies c ON c.id = m.company_id
      WHERE m.status = 'active' AND m.provider = $1 AND c.blocked_at IS NULL AND c.plan_expires_at < now() + make_interval(days => $2)
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.mandate_id = m.id AND p.status = 'created') LIMIT 50`, [provider, AUTOPAY_NOTICE_DAYS]);
  await each(ending, remindOrCharge);
  return done;
}

async function remindOrCharge(m) {
  const expires = new Date(m.expires), trial = m.current === 'trial';
  if (Date.now() - expires > 3 * DAY) {
    // We were away too long to charge fairly. Stop, and let them choose.
    await cancelAtCashfree(m.provider_ref); await endMandate(m, 'late'); return true;
  }
  if (new Date(m.reminded_for ?? 0).getTime() !== expires.getTime()) {
    const day = chargeDay(expires, trial), what = `${PLANS[m.plan].name}, ${m.seats} user${m.seats === 1 ? '' : 's'}`;
    const sent = await tell(m, trial ? `Your free trial ends on ${nice(istDay(expires))}` : `Your TAG CRM plan renews on ${nice(day)}`, {
      intro: `${trial ? `your free trial ends on ${nice(istDay(expires))}. To keep going, you don’t need to do anything:` : 'your plan is about to renew:'} ${rupees(m.amount_paise)} (${what}, ${PLAN_DAYS} days) will be taken by auto-pay on ${nice(day)}.`,
      button: 'See or cancel auto-pay', outro: 'Don’t want to continue? Cancel in Plan & billing before that day and nothing is taken.',
    });
    // Not sent: tried again on the next run. Nothing is charged until it has gone out.
    if (sent) await query('UPDATE mandates SET reminded_for = $2, reminded_at = now() WHERE id = $1', [m.id, expires]);
    return sent;
  }
  // Ask the bank the day before: banks need a day's notice, and until then cancelling is instant.
  const day = chargeDay(expires, trial, m.reminded_at);
  if (istDay(Date.now()) < addDays(day, -1)) return false;
  const s = await cashfree(sub(m.provider_ref));
  if (ENDED.includes(s.subscription_status)) { await endMandate(m, 'customer'); return true; }
  if (s.subscription_status !== 'ACTIVE') return false; // paused by the customer
  const id = `tagauto_${randomUUID().replaceAll('-', '')}`;
  // Our row first, so a payment can never exist that we don't know about. Only one can be open at a time.
  const { rows: [p] } = await query(
    `INSERT INTO payments (company_id, user_id, provider, provider_order_id, plan, seats, period, amount_paise, mandate_id, due_on)
     SELECT company_id, user_id, provider || '-auto', $2, plan, seats, 'month', amount_paise, id, $3::date FROM mandates WHERE id = $1 AND status = 'active'
     ON CONFLICT DO NOTHING RETURNING *`, [m.id, id, day]);
  if (!p) return false;
  try { await askBank(m, p); }
  catch (e) {
    // Refused: forget it and try again on the next run. No clear answer: keep the row; checkCharge finds out.
    console.error('autopay charge', e.message);
    const there = await cashfree(`${sub(m.provider_ref)}/payments/${id}`).then(() => true, x => (x.code === 'payment_id_not_found' ? false : null));
    if (there === false) { await query(`DELETE FROM payments WHERE id = $1 AND status = 'created'`, [p.id]); return false; }
  }
  // Nothing stops while the bank finishes: until the end of the 2nd day after the payment day.
  await query(`UPDATE companies SET grace_until = ($2::date + 3)::timestamp AT TIME ZONE 'Asia/Kolkata' WHERE id = $1`, [m.company_id, day]);
  // Cancelled in the same moment: take it back.
  const { rows: [still] } = await query('SELECT status FROM mandates WHERE id = $1', [m.id]);
  if (still.status !== 'active') { await stopCharge(m, p); await query('UPDATE companies SET grace_until = NULL WHERE id = $1', [m.company_id]); }
  return true;
}

const askBank = (m, p) => cashfree('/subscriptions/pay', {
  subscription_id: m.provider_ref, payment_id: p.provider_order_id, payment_type: 'CHARGE', payment_amount: p.amount_paise / 100,
  payment_schedule_date: `${isoDay(p.due_on)}T10:00:00+05:30`, payment_remarks: `TAG CRM ${PLANS[p.plan].name} ${PLAN_DAYS} days`,
});

// How one scheduled payment went. Cashfree retries a failed one through its day, so it counts as failed only the day after.
export async function checkCharge(p) {
  const { rows: [m] } = await query('SELECT * FROM mandates WHERE id = $1', [p.mandate_id]);
  if (!m || p.status !== 'created') return false;
  const s = await cashfree(`${sub(m.provider_ref)}/payments/${encodeURIComponent(p.provider_order_id)}`).catch(e => { if (e.code === 'payment_id_not_found') return { payment_status: 'FAILED' }; throw e; });
  if (s.payment_status === 'SUCCESS') {
    if (s.payment_id !== p.provider_order_id || s.payment_type !== 'CHARGE' || Math.round(Number(s.payment_amount) * 100) !== p.amount_paise) throw new Error('charge does not match');
    return Boolean((await applyPayment(p.provider_order_id, String(s.cf_payment_id ?? ''), 'autopay')).applied);
  }
  const today = istDay(Date.now()), due = isoDay(p.due_on), over = ['FAILED', 'CANCELLED'].includes(s.payment_status);
  if (over ? today <= due && s.payment_status !== 'CANCELLED' : today <= addDays(due, 2)) return false;
  if (!over && !await stopCharge(m, p)) return false;
  await query(`UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'created'`, [p.id]);
  if (m.status === 'active') { await cancelAtCashfree(m.provider_ref); await endMandate(m, 'failed'); }
  else await query('UPDATE companies SET grace_until = NULL WHERE id = $1', [m.company_id]);
  return true;
}

// A signed message from Cashfree about auto-pay. It only says "look at this"; the facts are asked from Cashfree.
export async function autopayEvent(event) {
  const d = event.data ?? {}, ref = String(d.subscription_id ?? d.subscription_details?.subscription_id ?? ''), id = String(d.payment_id ?? '');
  const { rows: [p] } = await query(`SELECT p.* FROM payments p JOIN mandates m ON m.id = p.mandate_id WHERE p.provider_order_id = $1 AND m.provider_ref = $2 AND p.provider = $3`, [id, ref, cashfreeProvider() + '-auto']);
  if (p) return checkCharge(p);
  const { rows: [m] } = await query('SELECT 1 FROM mandates WHERE provider_ref = $1', [ref]);
  return m ? await syncMandate(ref) === 'active' : false;
}
