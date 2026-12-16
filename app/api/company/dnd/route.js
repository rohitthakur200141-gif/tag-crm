import { query, transaction } from '@/lib/db';
import { route, json, fail, readBody, phoneKey } from '@/lib/api';
import { audit } from '@/lib/audit';
import { applyDndList } from '@/lib/privacy';

// The company's DND scrub list: numbers registered on the national Do Not Call list (NCPR), or anyone who asked
// not to be called. Leads with these numbers are marked DND. Owners and admins.

export const GET = route(async ({ user }) => {
  const { rows: [r] } = await query(
    `SELECT (SELECT count(*)::int FROM dnd_numbers WHERE company_id = $1) AS numbers,
            (SELECT max(added_at) FROM dnd_numbers WHERE company_id = $1) AS "updatedAt",
            (SELECT count(*)::int FROM leads WHERE company_id = $1 AND dnd AND anonymised_at IS NULL) AS leads`, [user.companyId]);
  return json(r);
}, { auth: 'admin', anyPlan: true });

// POST { numbers: [..], replace?: boolean }: adds numbers (or replaces the list). Up to 200,000 at a time.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  if (!Array.isArray(body.numbers)) return fail('Send a list of numbers.');
  if (body.numbers.length > 200000) return fail('That’s more than 200,000 numbers. Split the file and upload it in parts.');
  const keys = [...new Set(body.numbers.map(n => String(n ?? '').replace(/\D/g, '')).filter(d => d.length >= 10 && d.length <= 15).map(phoneKey))];
  if (!keys.length && !body.replace) return fail('No phone numbers found. Each number needs at least 10 digits.');
  await transaction(async q => {
    if (body.replace) {
      await q('DELETE FROM dnd_numbers WHERE company_id = $1', [user.companyId]);
      await q(`UPDATE leads SET dnd = false, dnd_source = NULL WHERE company_id = $1 AND dnd AND dnd_source = 'Scrub list'`, [user.companyId]);
    }
    for (let i = 0; i < keys.length; i += 5000) {
      await q(`INSERT INTO dnd_numbers (company_id, phone_key) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, [user.companyId, keys.slice(i, i + 5000)]);
    }
  });
  const marked = await applyDndList(user.companyId);
  audit(user, 'dnd.list', `${body.replace ? 'Replaced the list with' : 'Added'} ${keys.length} number${keys.length === 1 ? '' : 's'}; ${marked} lead${marked === 1 ? '' : 's'} marked DND`);
  return json({ added: keys.length, marked, skipped: body.numbers.length - keys.length });
}, { auth: 'admin', anyPlan: true });

// DELETE: empties the list; leads marked only because of it are no longer DND (ones marked by hand stay).
export const DELETE = route(async ({ user }) => {
  const { rowCount } = await query('DELETE FROM dnd_numbers WHERE company_id = $1', [user.companyId]);
  const { rowCount: freed } = await query(`UPDATE leads SET dnd = false, dnd_source = NULL WHERE company_id = $1 AND dnd AND dnd_source = 'Scrub list'`, [user.companyId]);
  audit(user, 'dnd.list', `Emptied the list (${rowCount} numbers); ${freed} lead${freed === 1 ? '' : 's'} no longer DND`);
  return json({ removed: rowCount, freed });
}, { auth: 'admin', anyPlan: true });
