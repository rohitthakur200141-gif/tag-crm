import 'server-only';
import { query } from './db';

// Who used TAG CRM on which day, for the admin panel (table user_days). Called for every page and request a person makes
// themselves; an open page's own regular requests don't count (option `background` in lib/api.js).
const SPELL = 5 * 6e4;
const g = globalThis;

export function noteActive(user) {
  const noted = (g.__tagActive ??= new Map()), now = Date.now();
  if (now - (noted.get(user.id) ?? 0) < SPELL) return;
  noted.set(user.id, now);
  query(
    `INSERT INTO user_days (user_id, company_id, day, hours)
     VALUES ($1, $2, (now() AT TIME ZONE 'Asia/Kolkata')::date, 1 << extract(hour FROM now() AT TIME ZONE 'Asia/Kolkata')::int)
     ON CONFLICT (user_id, day) DO UPDATE SET last_at = now(), beats = user_days.beats + 1, hours = user_days.hours | EXCLUDED.hours`,
    [user.id, user.companyId]).catch(e => { noted.delete(user.id); console.error('activity', e.message); });
}
