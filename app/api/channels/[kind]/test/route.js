import { route, json, fail } from '@/lib/api';
import { isConnected, loadChannel } from '@/lib/channels';
import { sendEmail } from '@/lib/email';

// POST: checks a connection without messaging any lead.
// WhatsApp: asks Meta about the phone number. Email: sends a test email to you. SMS and calling: checks the details are filled in.
export const POST = route(async ({ user, params }) => {
  const ch = await loadChannel(user.companyId, params.kind);
  if (!isConnected(params.kind, ch)) return fail('Fill in the required details and save first.');
  if (params.kind === 'whatsapp') {
    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${ch.settings.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, {
        headers: { authorization: `Bearer ${ch.secrets.token}` }, signal: AbortSignal.timeout(10000) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return fail(`Meta said: ${d?.error?.message ?? r.status}`);
      return json({ ok: true, message: `Connected to ${d.verified_name ?? 'your business'} (${d.display_phone_number ?? ch.settings.phoneNumberId}).` });
    } catch { return fail('Could not reach Meta. Check your internet connection.'); }
  }
  if (params.kind === 'email') {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { authorization: `Bearer ${ch.secrets.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: ch.settings.from, to: [user.email], subject: 'TAG CRM test email', text: 'Your email connection works. Leads will get emails from this address.' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return fail(`Resend said: ${d?.message ?? r.status}`);
      return json({ ok: true, message: `Test email sent to ${user.email}.` });
    } catch { return fail('Could not reach Resend.'); }
  }
  return json({ ok: true, message: 'Details are filled in. The first real message or call will confirm the connection.' });
}, { auth: 'admin', requires: 'active' });
