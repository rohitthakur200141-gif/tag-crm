import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { ENQUIRY_STATES } from '@/lib/admin-kinds';
import { adminLog } from '@/lib/admin';
import { cleanContact } from '@/lib/enquiries';
import { isId } from '@/lib/sales';

const find = async id => (isId(id) ? (await query('SELECT * FROM enquiries WHERE id = $1', [id])).rows[0] : null);

// PATCH { status?, note? } for any of them; { name, phone, email, company, service, message } too for a contact saved by hand.
export const PATCH = route(async ({ request, user, params }) => {
  const e = await find(params.id);
  if (!e) return fail('This contact is no longer here.', 404);
  const body = (await readBody(request)) ?? {};
  if (body.name !== undefined) {
    if (e.source !== 'manual') return fail('What a customer sent can’t be changed. Write it in your note instead.', 403);
    const c = cleanContact({ status: e.status, note: e.note, ...body });
    if (c.error) return fail(c.error, 422);
    await query('UPDATE enquiries SET name = $2, phone = $3, email = $4, company = $5, service = $6, message = $7, note = $8, status = $9, updated_at = now() WHERE id = $1',
      [e.id, c.name, c.phone, c.email, c.company, c.service, c.message, c.note, c.status]);
    await adminLog(user, 'contact.change', c.name);
    return json({ ok: true, message: 'Saved.' });
  }
  const status = Object.hasOwn(ENQUIRY_STATES, body.status ?? '') ? body.status : e.status, note = typeof body.note === 'string' ? text(body.note, 1500) : e.note;
  await query('UPDATE enquiries SET status = $2, note = $3, updated_at = now() WHERE id = $1', [e.id, status, note]);
  if (status !== e.status) await adminLog(user, 'contact.status', `${e.name}: ${ENQUIRY_STATES[status]}`);
  return json({ ok: true, message: 'Saved.' });
}, { auth: 'platform' });

// DELETE: for good (someone asked us to forget them, or it was a mistake).
export const DELETE = route(async ({ user, params }) => {
  const e = await find(params.id);
  if (!e) return fail('This contact is no longer here.', 404);
  await query('DELETE FROM enquiries WHERE id = $1', [e.id]);
  await adminLog(user, 'contact.delete', 'One contact deleted');
  return json({ ok: true, message: 'Deleted.' });
}, { auth: 'platform' });
