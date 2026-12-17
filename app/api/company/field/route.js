import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { fieldSettings } from '@/lib/field';
import { RADII } from '@/lib/field-kinds';

export const GET = route(async ({ user }) => json({ settings: await fieldSettings(user.companyId) }), { anyPlan: true });

// PATCH { on?, required?, radius? } (admins): GPS check-in for visits and meetings.
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const s = await fieldSettings(user.companyId);
  if (body.on !== undefined) s.on = body.on === true;
  if (body.required !== undefined) s.required = body.required === true;
  if (body.radius !== undefined) {
    if (!RADII.some(([r]) => r === body.radius)) return fail('Choose a distance.');
    s.radius = body.radius;
  }
  if (!s.on) s.required = false;
  await query('UPDATE companies SET field = $2 WHERE id = $1', [user.companyId, JSON.stringify(s)]);
  audit(user, 'settings.change', `GPS check-in: ${s.on ? `on${s.required ? ', required' : ''}, ${s.radius} m` : 'off'}`);
  return json({ settings: s });
}, { auth: 'admin' });
