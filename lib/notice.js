import 'server-only';
import { query } from './db';

// A short message we show at the top of the CRM to every customer (written in the admin panel), such as planned work tonight.
// Kept in app_settings under 'notice': { id, text, important, until }. until: the last day it shows, or null.
const KEEP = 6e4;
const g = globalThis;

export async function savedNotice() {
  const { rows: [r] } = await query(`SELECT value FROM app_settings WHERE key = 'notice'`);
  return r?.value ?? null;
}

// Asked for on every page, so it is remembered for a minute. Never stops a page from opening.
export async function currentNotice() {
  if (!g.__tagNotice || Date.now() - g.__tagNotice.at > KEEP) {
    g.__tagNotice = { at: Date.now(), value: await savedNotice().catch(e => { console.error('notice', e.message); return null; }) };
  }
  const { value } = g.__tagNotice;
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  return value && (!value.until || value.until >= today) ? value : null;
}

export async function saveNotice(value) {
  if (value) await query(`INSERT INTO app_settings (key, value) VALUES ('notice', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(value)]);
  else await query(`DELETE FROM app_settings WHERE key = 'notice'`);
  g.__tagNotice = undefined;
}
