import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { query } from '@/lib/db';
import { companySecurity, hashPassword, verifyPassword } from '@/lib/auth';
import { passwordProblem } from '@/lib/security-rules';
import { limited } from '@/lib/tokens';
import { route, json, fail, readBody } from '@/lib/api';

// POST { current, password }: changes your password and signs out your other devices.
// Someone who joined with Google and has no password yet chooses their first one without `current`.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const problem = passwordProblem(body?.password, await companySecurity(user.companyId));
  if (problem) return fail(problem.replace('a password', 'a new password'));
  if (limited('pw:' + user.id, 5, 15)) return fail('Too many tries. Wait 15 minutes.', 429);
  const { rows: [row] } = await query('SELECT password_hash, password_set FROM users WHERE id = $1', [user.id]);
  if (row.password_set && !(await verifyPassword(String(body?.current ?? ''), row.password_hash))) return fail('Your current password is not right.', 403);
  await query('UPDATE users SET password_hash = $2, password_set = true WHERE id = $1', [user.id, await hashPassword(body.password)]);
  const token = (await cookies()).get('tag_session')?.value ?? '';
  const keep = createHash('sha256').update(token).digest('hex');
  const { rowCount } = await query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, keep]);
  return json({ ok: true, signedOut: rowCount });
}, { anyPlan: true });
