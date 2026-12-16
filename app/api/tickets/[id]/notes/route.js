import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { findTicket } from '@/lib/tickets';

// POST { body }: add a note (what was done, what the customer said).
export const POST = route(async ({ request, user, params }) => {
  const t = await findTicket(user, params.id);
  if (!t) return fail('Ticket not found.', 404);
  const body = text((await readBody(request))?.body, 4000);
  if (!body) return fail('Write the note.');
  await query('INSERT INTO ticket_notes (ticket_id, user_id, body) VALUES ($1, $2, $3)', [t.id, user.id, body]);
  await query('UPDATE tickets SET updated_at = now() WHERE id = $1', [t.id]);
  return json({ ok: true }, 201);
}, { requires: 'active' });
