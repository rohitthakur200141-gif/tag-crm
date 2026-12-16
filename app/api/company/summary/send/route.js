import { route, json, fail, readBody } from '@/lib/api';
import { sendSummary } from '@/lib/summary';
import { limited } from '@/lib/tokens';

// POST { mode }: send the summary to yourself now, to see what it looks like.
export const POST = route(async ({ request, user }) => {
  if (limited('summary:' + user.id, 5, 60)) return fail('You’ve sent a few already. Try again in an hour.', 429);
  const body = await readBody(request) ?? {};
  const r = await sendSummary(user.companyId, body.mode === 'weekly' ? 'weekly' : 'daily', [user.email]);
  return json({ sent: r.sent, to: user.email });
}, { auth: 'admin', requires: 'active' });
