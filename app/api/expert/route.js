import { query } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { route, json, fail, readBody, text, cleanPhone, phoneDigits } from '@/lib/api';
import { EXPERT_TIMES, SUPPORT_EMAIL } from '@/lib/plans';
import { buttonEmail, sendEmail } from '@/lib/email';
import { clientIp } from '@/lib/client-ip';
import { limited } from '@/lib/tokens';

const line = (value, max) => text(value, max).replace(/\s+/g, ' ');

// POST { service, name, phone, day?, time?, message?, email?, company?, industry?, size?, page? }
// "Schedule an appointment" in the CRM and the request form on the website. Kept in the admin panel (Enquiries) and emailed to
// our team; nothing is sent to the visitor.
export const POST = route(async ({ request }) => {
  const b = await readBody(request) ?? {};
  if (b._hp) return json({ ok: true }); // people never see this box; bots fill it in
  const name = line(b.name, 90), phone = cleanPhone(b.phone), service = line(b.service, 90) || 'Request', day = text(b.day, 10);
  if (!name) return fail('Enter your name.', 422);
  if (!phone) return fail('Enter a valid mobile number.', 422);
  if (day) {
    const at = Date.parse(day + 'T00:00:00+05:30');
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !(at > Date.now() - 864e5 && at < Date.now() + 62 * 864e5)) return fail('Choose a day in the next 60 days.', 422);
  }
  if (limited('expert:' + clientIp(request), 6, 60) || limited('expert-all', 100, 60)) return fail(`Too many requests. Please write to ${SUPPORT_EMAIL}.`, 429);
  const time = EXPERT_TIMES.includes(b.time) ? b.time : '';
  const when = day ? new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) + (time ? `, ${time.toLowerCase()}` : '') : '';
  const facts = [['Name', name], ['Mobile', phone], ['Email', line(b.email, 120)], ['Company', line(b.company, 120)], ['Business type', line(b.industry, 80)], ['Team size', line(String(b.size ?? ''), 6)], ['Country or currency', line(b.region, 80)], ['Page', line(b.page, 200)]]
    .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
  const digits = phoneDigits(phone);
  const { html, text: plain } = buttonEmail({
    heading: day ? `Appointment: ${service}` : service,
    intro: `${when ? `Wanted on ${when}. ` : ''}${facts}`,
    button: 'Message on WhatsApp', url: `https://wa.me/${digits.length === 10 ? '91' + digits : digits.replace(/^0(?=\d{10}$)/, '91')}`,
    outro: line(b.message, 1500) ? `What they need: ${line(b.message, 1500)}` : 'They did not write a message. Call them to confirm.',
  });
  const crm = await currentUser().catch(() => null); // asked from inside the CRM
  const { rows: [saved] } = await query(
    `INSERT INTO enquiries (source, service, name, phone, email, company, industry, size, region, page, message, day, time)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [crm ? 'crm' : 'website', service, name, phone, line(b.email, 120), line(b.company, 120), line(b.industry, 80), line(String(b.size ?? ''), 6), line(b.region, 80), line(b.page, 200), text(b.message, 1500), day || null, time])
    .catch(e => { console.error('enquiry', e.message); return { rows: [] }; });
  const sent = await sendEmail({ to: SUPPORT_EMAIL, subject: `${day ? 'Appointment' : 'Request'}: ${service}, ${name}`, html, text: plain });
  if (saved && sent.ok) await query('UPDATE enquiries SET emailed = true WHERE id = $1', [saved.id]);
  // Saved is enough: we see it in the admin panel even when the email could not go out.
  if (!sent.ok && !saved) return fail(`Your request could not be sent. Please write to ${SUPPORT_EMAIL}.`, 502);
  return json({ ok: true }, 201);
}, { auth: 'none' });
