import { route, json, fail } from '@/lib/api';
import { pushTo } from '@/lib/push';
import { limited } from '@/lib/tokens';

// POST: send yourself a test notification on every device you turned them on.
export const POST = route(async ({ user }) => {
  if (limited('pushtest:' + user.id, 10, 10)) return fail('That’s a few tests already. Try again in a few minutes.', 429);
  const sent = await pushTo([user.id], { title: 'TAG CRM', body: 'Notifications work. You’ll hear about callbacks, tasks and new leads here.', url: '/', tag: 'test' });
  return json({ sent });
}, { anyPlan: true });
