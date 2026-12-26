import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { enquiries } from '@/lib/admin-stats';
import { ENQUIRY_STATES } from '@/lib/admin-kinds';
import { adminLog } from '@/lib/admin';
import { cleanContact } from '@/lib/enquiries';

// GET ?q&status&page: requests from the website and the CRM, and contacts saved by hand. all=1: for Excel.
export const GET = route(async ({ request, user }) => {
  const p = new URL(request.url).searchParams, status = p.get('status'), all = p.get('all') === '1';
  const found = await enquiries({ q: text(p.get('q'), 80), status: Object.hasOwn(ENQUIRY_STATES, status ?? '') ? status : null, page: Math.max(0, Number.parseInt(p.get('page'), 10) || 0), all });
  if (all) await adminLog(user, 'export.enquiries', `Downloaded ${found.rows.length} enquiries and saved contacts`);
  return json(found);
}, { auth: 'platform' });

// POST { name, phone?, email?, company?, service?, message?, note?, status? }: saves a contact by hand.
export const POST = route(async ({ request, user }) => {
  const c = cleanContact(await readBody(request));
  if (c.error) return fail(c.error, 422);
  await query(
    `INSERT INTO enquiries (source, name, phone, email, company, service, message, note, status) VALUES ('manual', $1, $2, $3, $4, $5, $6, $7, $8)`,
    [c.name, c.phone, c.email, c.company, c.service, c.message, c.note, c.status]);
  await adminLog(user, 'contact.add', c.name);
  return json({ ok: true, message: 'Contact saved.' }, 201);
}, { auth: 'platform' });
