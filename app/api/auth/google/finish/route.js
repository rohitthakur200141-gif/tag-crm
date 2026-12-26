import { randomBytes } from 'node:crypto';
import { query, transaction } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { finishSignIn } from '@/lib/devices';
import { clearGoogle, connectGoogle, googlePerson } from '@/lib/google';
import { createCompany } from '@/lib/new-company';
import { mobileNumber } from '@/lib/phone';
import { createToken, limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { audit } from '@/lib/audit';
import { route, json, fail, readBody, text } from '@/lib/api';

const nobodyKnows = () => hashPassword(randomBytes(32).toString('base64url'));

// The last step of "Continue with Google". Who it is comes only from the cookie set after Google vouched for them.
// POST { company, industry, name, phone }  a new company
//      { password } (keeps it working) or { onlyGoogle: true }  first time with Google on an account whose email was never confirmed
//      { confirm: true }  yes, move my login to this phone or computer
//      {}  sign in
export const POST = route(async ({ request }) => {
  const body = await readBody(request) ?? {};
  if (limited('google-ip:' + clientIp(request), 60, 15)) return fail('Too many sign-in attempts from here. Try again in 15 minutes.', 429);
  const person = await googlePerson();
  if (!person) return fail('That took too long. Please continue with Google again.', 401);
  let { user } = person;

  if (person.step === 'other') return fail('This email is connected to a different Google account. Sign in with your password instead.', 409);
  if (person.step === 'signup') {
    const company = text(body.company, 120), name = text(body.name, 120) || person.name;
    if (!company || !name) return fail('Enter your company name and your name.');
    const phone = mobileNumber(body.phone);
    if (!phone) return fail(body.phone ? 'That phone number is not valid.' : 'Enter your phone number.');
    if (limited('signup-ip:' + clientIp(request), 10, 60)) return fail('Too many new accounts from here. Try again in an hour.', 429);
    user = await createCompany({ company, name, email: person.email, phone, industry: body.industry, language: person.language, passwordHash: await nobodyKnows(), googleSub: person.sub });
    if (!user) return fail('An account with this email already exists. Sign in instead.', 409);
  } else {
    if (!user.active) {
      audit(user, 'auth.login_blocked', user.email);
      return fail('Your account has been switched off. Ask your company’s admin to switch it back on.', 403);
    }
    if (person.step === 'link') {
      if (body.onlyGoogle === true && !body.password && person.googleMail) {
        // Google proves the mailbox is theirs, like a reset link would: the old password and every open login stop working.
        const hash = await nobodyKnows();
        await transaction(async q => {
          await q('UPDATE users SET password_hash = $2, password_set = false WHERE id = $1', [user.id, hash]);
          await q('DELETE FROM sessions WHERE user_id = $1', [user.id]);
        });
      } else {
        if (limited('google-link:' + user.id, 10, 15)) return fail('Too many attempts. Try again in 15 minutes.', 429);
        if (typeof body.password !== 'string' || !(await verifyPassword(body.password, user.passwordHash))) return fail('Your password is not right.', 403);
      }
    }
    if (!user.googleSub) {
      if (!(await connectGoogle(person))) return fail('This email is connected to a different Google account. Sign in with your password instead.', 409);
      audit(user, 'auth.google_on', person.email);
    }
    if (user.twoFactorAt && !person.passed2fa) return json({ twoFactor: true, ticket: await createToken(user.id, 'login2fa') });
  }

  const result = await finishSignIn(user, request, { google: true, confirmed: body.confirm === true });
  if (result.error) return fail(result.error, result.status);
  if (result.ok) { await clearGoogle(person); audit(user, 'auth.login', `${user.email} (with Google)`); }
  return json(result);
}, { auth: 'none' });
