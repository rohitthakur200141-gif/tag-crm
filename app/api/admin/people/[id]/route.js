import { route, json, fail, readBody } from '@/lib/api';
import { person } from '@/lib/admin-stats';
import { changePerson } from '@/lib/admin';
import { emailLinkBase } from '@/lib/site';
import { isId } from '@/lib/sales';
import { isMainEmail } from '@/lib/platform';

export const GET = route(async ({ params }) => {
  const found = isId(params.id) ? await person(params.id) : null;
  return found ? json({ person: { ...found, main: Boolean(found.verifiedAt) && isMainEmail(found.email) } }) : fail('Person not found.', 404);
}, { auth: 'platform' });

// POST { action, … }: signout, devices, twofactor, reset, verify, off, on, edit { name, phone, email } or helper { on }.
export const POST = route(async ({ request, user, params }) => {
  const { action, ...body } = (await readBody(request)) ?? {};
  const r = await changePerson(user, params.id, action, body, emailLinkBase(request));
  return r.error ? fail(r.error, r.status) : json(r);
}, { auth: 'platform' });
