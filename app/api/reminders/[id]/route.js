import { route, json, fail } from '@/lib/api';
import { completeReminder } from '@/lib/agent';

// PATCH /api/reminders/:id marks a reminder done.
export const PATCH = route(async ({ user, params }) => {
  const result = await completeReminder(user, params.id);
  return result.ok ? json(result) : fail(result.error, 404);
});
