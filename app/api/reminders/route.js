import { route, json, fail, readBody } from '@/lib/api';
import { addReminder, openReminders } from '@/lib/agent';

// GET /api/reminders: your open reminders.
export const GET = route(async ({ user }) => json({ reminders: await openReminders(user) }));

// POST /api/reminders { text, dueAt, leadId? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const result = await addReminder(user, { text: body?.text, dueAt: body?.dueAt, leadId: body?.leadId || null });
  return result.ok ? json(result, 201) : fail(result.error);
}, { requires: 'active' });
