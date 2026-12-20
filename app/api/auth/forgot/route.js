import { query } from '@/lib/db';
import { validEmail } from '@/lib/auth';
import { sendResetEmail, limited } from '@/lib/tokens';
import { emailLinkBase } from '@/lib/site';
import { clientIp } from '@/lib/client-ip';
import { route, json, fail, readBody, text } from '@/lib/api';

// POST { email }. Always answers the same way, so nobody can learn which emails have accounts.
export const POST = route(async ({ request }) => {
  const body = await readBody(request);
  const email = text(body?.email, 254).toLowerCase();
  if (!validEmail(email)) return fail('Enter a valid email address.');
  if (limited('forgot-ip:' + clientIp(request), 10, 15)) return fail('Too many requests. Try again in 15 minutes.', 429);
  const done = { ok: true, message: 'If that email has a TAG CRM account, we’ve sent it a link to reset the password. Check your inbox and spam folder.' };
  if (limited('forgot:' + email, 3, 15)) return json(done);

  const { rows: [user] } = await query('SELECT id, name, email FROM users WHERE email = $1', [email]);
  if (!user) return json(done);
  const base = emailLinkBase(request);
  if (!base) return fail('Password reset isn’t set up on this server yet. Ask your account owner for help.', 503);
  const sent = await sendResetEmail(user, base);
  if (!sent.ok) return fail('We couldn’t send the email right now. Please try again in a few minutes.', 503);
  return json(done);
}, { auth: 'none' });

export const dynamic = 'force-dynamic';
