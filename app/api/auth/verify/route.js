import { query } from '@/lib/db';
import { consumeToken } from '@/lib/tokens';
import { route, json, fail, readBody } from '@/lib/api';

// POST { token }: confirms the email address from the link we sent.
// The page posts this from the browser, so link scanners that only fetch the page don't use it up.
export const POST = route(async ({ request }) => {
  const body = await readBody(request);
  const userId = await consumeToken(body?.token, 'verify');
  if (!userId) return fail('This link has expired or was already used. Sign in and ask for a new one.', 410);
  const { rows: [u] } = await query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 RETURNING email', [userId]);
  return json({ ok: true, email: u?.email });
}, { auth: 'none' });
