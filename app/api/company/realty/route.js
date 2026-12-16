import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { realtySettings } from '@/lib/realty';
import { findTemplate } from '@/lib/messaging';
import { REMINDER_HOURS } from '@/lib/realty-kinds';
import { audit } from '@/lib/audit';

export const GET = route(async ({ user }) => {
  const { zone, ...s } = await realtySettings(user.companyId);
  return json({ settings: s });
}, { anyPlan: true });

// PATCH { reminderHours, confirmTemplateId, reminderTemplateId } (admins)
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const s = { ...(await realtySettings(user.companyId)) };
  delete s.zone;
  if (body.reminderHours !== undefined) {
    if (!REMINDER_HOURS.some(([h]) => h === body.reminderHours)) return fail('Choose when to remind.');
    s.reminderHours = body.reminderHours;
  }
  for (const k of ['confirmTemplateId', 'reminderTemplateId']) {
    if (body[k] === undefined) continue;
    if (body[k] && !(await findTemplate(user.companyId, body[k]))) return fail('That template was not found.');
    s[k] = body[k] || null;
  }
  await query('UPDATE companies SET realty = $2 WHERE id = $1', [user.companyId, JSON.stringify(s)]);
  audit(user, 'settings.change', 'Site visit reminders');
  return json({ settings: s });
}, { auth: 'admin', requires: 'active' });
