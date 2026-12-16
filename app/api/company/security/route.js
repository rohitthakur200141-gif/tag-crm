import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { PASSWORD_MINS, TWO_FACTOR_RULES, securityOf } from '@/lib/security-rules';

// Sign-in rules for the whole company: two-step sign-in and password strength. Owners and admins.
export const GET = route(async ({ user }) => {
  const { rows: [c] } = await query('SELECT security FROM companies WHERE id = $1', [user.companyId]);
  const { rows: [n] } = await query(
    `SELECT count(*)::int AS people, count(*) FILTER (WHERE totp_enabled_at IS NOT NULL)::int AS "withTwoFactor" FROM users WHERE company_id = $1 AND active`, [user.companyId]);
  return json({ security: securityOf(c.security), ...n });
}, { auth: 'admin', anyPlan: true });

// PATCH { require2fa?, passwordMin?, passwordMix? }. New password rules apply to the next password each person sets.
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const { rows: [c] } = await query('SELECT security FROM companies WHERE id = $1', [user.companyId]);
  const before = securityOf(c.security);
  const next = { ...before };
  if (body.require2fa !== undefined) {
    if (!TWO_FACTOR_RULES.some(r => r.id === body.require2fa)) return fail('Choose who must use two-step sign-in.');
    next.require2fa = body.require2fa;
  }
  if (body.passwordMin !== undefined) {
    if (!PASSWORD_MINS.includes(Number(body.passwordMin))) return fail('Choose a password length.');
    next.passwordMin = Number(body.passwordMin);
  }
  if (body.passwordMix !== undefined) next.passwordMix = body.passwordMix === true;
  // Asking everyone (or admins) to use it: you must already use it yourself, so you can't lock yourself out by mistake.
  if (next.require2fa !== 'off' && before.require2fa === 'off' && !user.twoFactor) return fail('Switch on two-step sign-in for yourself first (just above), then require it for others.');
  await query('UPDATE companies SET security = $2::jsonb WHERE id = $1', [user.companyId, JSON.stringify(next)]);
  const what = [];
  if (next.require2fa !== before.require2fa) what.push(`two-step sign-in: ${TWO_FACTOR_RULES.find(r => r.id === next.require2fa).label.toLowerCase()}`);
  if (next.passwordMin !== before.passwordMin) what.push(`passwords ${next.passwordMin}+ characters`);
  if (next.passwordMix !== before.passwordMix) what.push(next.passwordMix ? 'passwords need letters and numbers' : 'passwords need not mix letters and numbers');
  if (what.length) audit(user, 'security.change', what.join('; '));
  return json({ security: next });
}, { auth: 'admin', anyPlan: true });
