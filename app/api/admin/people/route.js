import { route, json, text } from '@/lib/api';
import { people } from '@/lib/admin-stats';
import { PEOPLE_SHOWS } from '@/lib/admin-kinds';
import { adminLog } from '@/lib/admin';

// GET ?q&show&role=owner|team&page: everyone with a login, in every company. all=1: the whole list at once, for Excel.
export const GET = route(async ({ request, user }) => {
  const p = new URL(request.url).searchParams, show = p.get('show'), all = p.get('all') === '1';
  const found = await people({
    q: text(p.get('q'), 80), show: Object.hasOwn(PEOPLE_SHOWS, show ?? '') ? show : 'all', role: ['owner', 'team'].includes(p.get('role')) ? p.get('role') : null,
    page: Math.max(0, Number.parseInt(p.get('page'), 10) || 0), all,
  });
  if (all) await adminLog(user, 'export.contacts', `Downloaded ${found.rows.length} contacts`);
  return json(found);
}, { auth: 'platform' });
