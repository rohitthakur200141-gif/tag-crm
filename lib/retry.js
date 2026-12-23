import 'server-only';
import { query } from './db';

// Second reminders whose time has come take the place of the first one, so the normal callback alerts, pushes and
// the Follow-ups list pick them up. A callback removed or moved later in the meantime wins, and the second try is dropped.
export async function startRetries(companyId = null) {
  const { rowCount, affectedRows } = await query(
    `UPDATE leads SET next_call_at = CASE WHEN next_call_at <= retry_at THEN retry_at ELSE next_call_at END, retry_at = NULL
      WHERE retry_at <= now() AND ($1::uuid IS NULL OR company_id = $1)`, [companyId]);
  return rowCount ?? affectedRows ?? 0;
}
