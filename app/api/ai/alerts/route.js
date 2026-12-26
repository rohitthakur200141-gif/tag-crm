import { route, json } from '@/lib/api';
import { dueNow } from '@/lib/agent';
import { maybeTick } from '@/lib/scheduler';

// GET /api/ai/alerts: reminders, callbacks and tasks that became due in the last 10 minutes.
// Open pages call this every minute, so it also nudges the scheduler (drips, timed automations) when no cron is set.
export const GET = route(async ({ user }) => { maybeTick(); return json(await dueNow(user)); }, { background: true });
