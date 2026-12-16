import { emailConfigured } from '@/lib/email';
import { sendVerifyEmail, limited } from '@/lib/tokens';
import { emailLinkBase } from '@/lib/site';
import { route, json, fail } from '@/lib/api';

// POST {}: sends the signed-in user a new verification link.
export const POST = route(async ({ request, user }) => {
  if (user.emailVerifiedAt) return json({ ok: true, already: true });
  if (limited('verify:' + user.id, 3, 15)) return fail('We just sent one. Wait a few minutes before asking again.', 429);
  const base = emailLinkBase(request);
  if (!base) return fail('Email isn’t set up on this server yet.', 503);
  const sent = await sendVerifyEmail(user, base);
  if (!sent.ok) return fail('We couldn’t send the email right now. Please try again in a few minutes.', 503);
  return json({ ok: true, emailReady: emailConfigured() });
}, { anyPlan: true });
