import { route, json, text } from '@/lib/api';
import { companies } from '@/lib/admin-stats';
import { COMPANY_SHOWS, COMPANY_SORTS } from '@/lib/admin-kinds';
import { adminLog } from '@/lib/admin';

// GET ?q&show&sort&page: every company. all=1: the whole list at once, for Excel.
export const GET = route(async ({ request, user }) => {
  const p = new URL(request.url).searchParams, show = p.get('show'), sort = p.get('sort'), all = p.get('all') === '1';
  const found = await companies({
    q: text(p.get('q'), 80), show: Object.hasOwn(COMPANY_SHOWS, show ?? '') ? show : 'all', sort: Object.hasOwn(COMPANY_SORTS, sort ?? '') ? sort : 'new',
    page: Math.max(0, Number.parseInt(p.get('page'), 10) || 0), all,
  });
  if (all) await adminLog(user, 'export.companies', `Downloaded ${found.rows.length} companies`);
  return json(found);
}, { auth: 'platform' });
