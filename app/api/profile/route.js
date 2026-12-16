import { query } from '@/lib/db';
import { route, json, fail, readBody, cleanPhone, text } from '@/lib/api';

// PATCH /api/profile { name?, phone? }: your name and contact number (shown on shared property pages and messages).
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  let phone = user.phone ?? null;
  if (body?.phone !== undefined) {
    phone = body.phone ? cleanPhone(body.phone) : null;
    if (body.phone && !phone) return fail('That phone number is not valid.');
  }
  let name = user.name;
  if (body?.name !== undefined) {
    name = text(body.name, 120);
    if (!name) return fail('Enter your name.');
  }
  await query('UPDATE users SET phone = $2, name = $3 WHERE id = $1', [user.id, phone, name]);
  return json({ phone, name });
}, { anyPlan: true });
