import { query, transaction } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { audit } from '@/lib/audit';
import { member } from '@/lib/team';

// POST: switch a teammate back on, if a seat is free. They sign in with their old password.
export const POST = route(async ({ user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  if (m.active) return fail(`${m.name} is already on.`);
  const ok = await transaction(async q => {
    await q('SELECT id FROM companies WHERE id = $1 FOR UPDATE', [user.companyId]);
    const { rows: [{ count }] } = await q('SELECT count(*)::int AS count FROM users WHERE company_id = $1 AND active', [user.companyId]);
    if (count >= user.access.seats) return false;
    await q('UPDATE users SET active = true, deactivated_at = NULL WHERE id = $1 AND company_id = $2', [m.id, user.companyId]);
    return true;
  });
  if (!ok) return fail(`All ${user.access.seats} seats are in use. Add a seat on the Plan & billing page first.`, 402);
  audit(user, 'team.reactivate', m.name, m.id);
  return json({ ok: true });
}, { auth: 'admin', requires: 'team' });
