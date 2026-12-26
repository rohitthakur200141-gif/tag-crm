import { route, json } from '@/lib/api';
import { overview } from '@/lib/admin-stats';

// GET ?days=1|7|30|90|365: totals for those days (up to today) against the days before, graphs, and who needs a call.
const DAYS = [1, 7, 30, 90, 365];
export const GET = route(async ({ request }) => {
  const days = Number(new URL(request.url).searchParams.get('days'));
  return json(await overview(DAYS.includes(days) ? days : 30));
}, { auth: 'platform', background: true });
