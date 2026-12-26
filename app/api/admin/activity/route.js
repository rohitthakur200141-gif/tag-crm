import { route, json } from '@/lib/api';
import { activity } from '@/lib/admin-stats';
import { isDay } from '@/lib/admin-kinds';

// GET ?day=YYYY-MM-DD: who used TAG CRM that day (today unless given) and who didn't.
export const GET = route(async ({ request }) => {
  const day = new URL(request.url).searchParams.get('day');
  return json(await activity(isDay(day) ? day : null));
}, { auth: 'platform', background: true });
