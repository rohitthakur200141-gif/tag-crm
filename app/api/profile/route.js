import { query } from '@/lib/db';
import { route, json, fail, readBody, cleanPhone, text } from '@/lib/api';
import { cookies } from 'next/headers';
import { LANG_COOKIE, isLang } from '@/lib/i18n/languages';

// PATCH /api/profile { name?, phone?, language? }: your name and contact number (shown on shared property pages and messages),
// and the language you use TAG CRM in.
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
  let language = user.language ?? null;
  if (body?.language !== undefined) {
    if (!isLang(body.language)) return fail('Choose a language.');
    language = body.language;
    (await cookies()).set(LANG_COOKIE, language, { path: '/', sameSite: 'lax', maxAge: 365 * 864e2 });
  }
  await query('UPDATE users SET phone = $2, name = $3, language = $4 WHERE id = $1', [user.id, phone, name, language]);
  return json({ phone, name, language });
}, { anyPlan: true });
