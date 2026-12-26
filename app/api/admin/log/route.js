import { route, json, text } from '@/lib/api';
import { activityLog } from '@/lib/admin-stats';
import { LOG_GROUPS } from '@/lib/admin-kinds';
import { adminActions } from '@/lib/admin';

// GET ?group&q&before: what happened in every company, newest first. of=panel: what was done in this panel.
export const GET = route(async ({ request }) => {
  const p = new URL(request.url).searchParams;
  if (p.get('of') === 'panel') return json({ items: await adminActions({ limit: 300 }), more: false });
  const before = Number.parseInt(p.get('before'), 10);
  return json(await activityLog({ group: Object.hasOwn(LOG_GROUPS, p.get('group') ?? '') ? p.get('group') : null, q: text(p.get('q'), 80), before: before > 0 ? before : null }));
}, { auth: 'platform' });
