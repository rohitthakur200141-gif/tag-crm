import 'server-only';
import webpush from 'web-push';
import { after } from 'next/server';
import { query } from './db';
import { CLOSED_TYPES, namesOfType, setupOf } from './industries';

// Push notifications to phones and browsers (Web Push). The signing keys come from VAPID_PUBLIC_KEY /
// VAPID_PRIVATE_KEY when set (production); otherwise TAG CRM makes a pair once and keeps it in app_settings.
// Browsers allow push only on https:// (and on localhost for testing). iPhones need the app added to the Home Screen first.

let keys = null;
export async function vapidKeys() {
  if (keys) return keys;
  let k;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    k = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    const made = webpush.generateVAPIDKeys();
    await query(`INSERT INTO app_settings (key, value) VALUES ('vapid', $1::jsonb) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(made)]);
    const { rows: [r] } = await query(`SELECT value FROM app_settings WHERE key = 'vapid'`);
    k = r.value;
  }
  // Who sends them: an https address or an email. On a computer for testing (http://localhost) the address isn't accepted.
  const site = process.env.APP_URL?.replace(/\/+$/, '');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || (/^https:\/\//.test(site) ? site : 'mailto:support@example.com'), k.publicKey, k.privateKey);
  return keys = k;
}

export async function saveSubscription(user, sub, userAgent) {
  const endpoint = String(sub?.endpoint ?? '');
  const p256dh = String(sub?.keys?.p256dh ?? ''), auth = String(sub?.keys?.auth ?? '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return false;
  await query(
    `INSERT INTO push_subscriptions (company_id, user_id, endpoint, p256dh, auth, user_agent) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (endpoint) DO UPDATE SET company_id = EXCLUDED.company_id, user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent`,
    [user.companyId, user.id, endpoint, p256dh, auth, String(userAgent ?? '').slice(0, 300) || null]);
  return true;
}

// Sends { title, body, url, tag } to every device of these people. Dead subscriptions are removed. Returns how many arrived.
export async function pushTo(userIds, payload) {
  const ids = [...new Set((userIds ?? []).filter(Boolean))];
  if (!ids.length) return 0;
  const { rows } = await query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions s WHERE user_id = ANY($1::uuid[]) AND NOT EXISTS (SELECT 1 FROM companies c WHERE c.id = s.company_id AND c.blocked_at IS NOT NULL)', [ids]);
  if (!rows.length) return 0;
  await vapidKeys();
  const body = JSON.stringify({ title: String(payload.title).slice(0, 80), body: String(payload.body ?? '').slice(0, 200), url: payload.url ?? '/', tag: payload.tag });
  let sent = 0;
  await Promise.all(rows.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: 'high' });
      sent++;
      await query('UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1', [s.id]);
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      else console.error('push', e?.statusCode ?? '', e?.body ?? e?.message ?? e);
    }
  }));
  return sent;
}

// After the response: never slows down or breaks the action that caused it.
export function pushLater(userIds, payload) {
  const run = () => pushTo(userIds, payload).catch(e => console.error('push', e));
  try { after(run); } catch { run(); }
}

// Run by the scheduler: reminders, tasks and callbacks that just became due, each pushed once.
export async function processPush() {
  const { rows: subs } = await query('SELECT 1 FROM push_subscriptions LIMIT 1');
  if (!subs.length) return 0;
  let n = 0;
  const { rows: rem } = await query(
    `UPDATE reminders SET pushed_at = now() WHERE id IN (
       SELECT r.id FROM reminders r WHERE r.done_at IS NULL AND r.pushed_at IS NULL AND r.due_at <= now() AND r.due_at > now() - interval '1 hour'
         AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = r.user_id) LIMIT 200)
     RETURNING id, user_id AS "userId", lead_id AS "leadId", text`);
  for (const r of rem) n += await pushTo([r.userId], { title: 'Reminder', body: r.text, url: r.leadId ? `/?lead=${r.leadId}` : '/', tag: 'r' + r.id });
  const { rows: tasks } = await query(
    `UPDATE tasks SET pushed_at = now() WHERE id IN (
       SELECT t.id FROM tasks t WHERE t.done_at IS NULL AND t.pushed_at IS NULL AND t.due_at <= now() AND t.due_at > now() - interval '1 hour'
         AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = t.user_id) LIMIT 200)
     RETURNING id, user_id AS "userId", lead_id AS "leadId", title`);
  for (const t of tasks) n += await pushTo([t.userId], { title: 'Task due', body: t.title, url: t.leadId ? `/?lead=${t.leadId}` : '/tasks', tag: 't' + t.id });
  // Callbacks: per company, skipping leads in a closed stage.
  const { rows: companies } = await query(`SELECT DISTINCT c.id, c.industry, c.stages FROM companies c JOIN push_subscriptions s ON s.company_id = c.id WHERE c.blocked_at IS NULL`);
  for (const c of companies) {
    const closed = namesOfType(setupOf(c).stages, ...CLOSED_TYPES);
    const { rows: due } = await query(
      `UPDATE leads SET callback_pushed_for = next_call_at WHERE id IN (
         SELECT l.id FROM leads l WHERE l.company_id = $1 AND l.assigned_to IS NOT NULL AND l.next_call_at <= now() AND l.next_call_at > now() - interval '30 minutes'
           AND l.callback_pushed_for IS DISTINCT FROM l.next_call_at AND NOT (l.status = ANY($2::text[])) LIMIT 200)
       RETURNING id, name, phone, assigned_to AS "userId"`, [c.id, closed]);
    for (const l of due) n += await pushTo([l.userId], { title: 'Time to call', body: l.name, url: `/?lead=${l.id}`, tag: 'c' + l.id });
  }
  return n;
}
