import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { captureLeads, logFailure, unpack } from '@/lib/capture';
import { limited } from '@/lib/tokens';
import { isId } from '@/lib/sales';

// IndiaMART "Fetch now": pulls the last day's enquiries with the seller's CRM key.
// IndiaMART allows one pull every few minutes, so we do too.
export const POST = route(async ({ user, params }) => {
  if (!isId(params.id)) return fail('Lead source not found.', 404);
  const { rows: [s] } = await query('SELECT * FROM lead_sources WHERE id = $1 AND company_id = $2', [params.id, user.companyId]);
  if (!s || s.kind !== 'indiamart') return fail('Lead source not found.', 404);
  if (!s.secrets?.crmKey) return fail('Add your IndiaMART CRM key first.');
  if (limited('im:' + s.id, 1, 5)) return fail('IndiaMART allows one fetch every 5 minutes. Try again shortly.', 429);
  const r = await fetch(`https://mapi.indiamart.com/wservce/crm/crmListing/v2/?glusr_crm_key=${encodeURIComponent(s.secrets.crmKey)}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  const data = await r?.json().catch(() => null);
  if (!data) { await logFailure(s, 'IndiaMART did not answer'); return fail('IndiaMART did not answer. Try again later.', 502); }
  if (String(data.CODE) !== '200') {
    const msg = data.MESSAGE || `IndiaMART answered ${data.CODE}`;
    if (!/no lead/i.test(msg)) await logFailure(s, msg);
    return /no lead/i.test(msg) ? json({ added: 0, duplicates: 0, invalid: 0, message: 'No new enquiries in the last day.' }) : fail(msg, 502);
  }
  const { items } = await unpack('indiamart', data, s);
  const result = await captureLeads(s, items);
  return json({ added: result.added, duplicates: result.duplicates, invalid: result.invalid });
}, { auth: 'admin', requires: 'active' });
