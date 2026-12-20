import { transaction } from '@/lib/db';
import { hashPassword, validEmail } from '@/lib/auth';
import { finishSignIn } from '@/lib/devices';
import { passwordProblem } from '@/lib/security-rules';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { route, json, fail, readBody, text } from '@/lib/api';
import { sendVerifyEmail } from '@/lib/tokens';
import { emailLinkBase } from '@/lib/site';
import { INDUSTRIES } from '@/lib/industries';
import { isLang } from '@/lib/i18n/languages';

// Creates a company and its owner account, then signs the owner in.
export const POST = route(async ({ request }) => {
  if (limited('signup-ip:' + clientIp(request), 10, 60)) return fail('Too many new accounts from here. Try again in an hour.', 429);
  const body = await readBody(request);
  const company = text(body?.company, 120);
  const name = text(body?.name, 120);
  const email = text(body?.email, 254).toLowerCase();
  if (!company || !name) return fail('Enter your company name and your name.');
  const industry = INDUSTRIES[body?.industry] ? body.industry : 'real_estate';
  const t = INDUSTRIES[industry];
  if (!validEmail(email)) return fail('Enter a valid email address.');
  const pwProblem = passwordProblem(body?.password);
  if (pwProblem) return fail(pwProblem);

  const passwordHash = await hashPassword(body.password);
  const user = await transaction(async q => {
    const taken = await q('SELECT 1 FROM users WHERE email = $1', [email]);
    if (taken.rows.length) return null;
    const { rows: [c] } = await q('INSERT INTO companies (name, industry, stages, fields) VALUES ($1, $2, $3::jsonb, $4::jsonb) RETURNING id',
      [company, industry, JSON.stringify(t.stages), JSON.stringify(t.fields)]);
    const { rows: [u] } = await q(
      `INSERT INTO users (company_id, name, email, password_hash, role, language) VALUES ($1, $2, $3, $4, 'owner', $5) RETURNING id, name, email, company_id AS "companyId"`,
      [c.id, name, email, passwordHash, isLang(body?.language) ? body.language : null],
    );
    return u;
  });
  if (!user) return fail('An account with this email already exists. Sign in instead.', 409);
  // Their first phone or computer: recorded without a code.
  await finishSignIn(user, request);
  // Not awaited for errors: the account works even if the email can't go out right now.
  const base = emailLinkBase(request);
  if (base) await sendVerifyEmail(user, base).catch(() => {});
  return json({ ok: true }, 201);
}, { auth: 'none' });
