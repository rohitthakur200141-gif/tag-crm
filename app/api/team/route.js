import { query, transaction } from '@/lib/db';
import { companySecurity, hashPassword, isAdmin, seesAll, visibleIds, validEmail } from '@/lib/auth';
import { passwordProblem } from '@/lib/security-rules';
import { route, json, fail, readBody, text, parseDate } from '@/lib/api';
import { permissionsFor } from '@/lib/permissions';
import { audit } from '@/lib/audit';
import { isId } from '@/lib/sales';
import { sendTeamEmail } from '@/lib/tokens';
import { emailLinkBase } from '@/lib/site';

// GET: teammates. Owners and admins get everyone (with ?all=1 also people who were switched off); managers get
// their teams; others get names only (for labels). Owners, admins and managers also see emails, roles and switches.
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams;
  const since = parseDate(sp.get('since')) || new Date(Date.now() - 864e5);
  const admin = isAdmin(user);
  const manager = !admin && user.role === 'manager';
  const ids = seesAll(user) ? null : manager ? visibleIds(user) : null;
  const { rows } = await query(
    `SELECT u.id, u.name, u.role, u.active, u.team_id AS "teamId", t.name AS "teamName", u.daily_call_target AS "dailyCallTarget",
            CASE WHEN $2 THEN u.email END AS email, CASE WHEN $2 THEN u.permissions END AS saved, u.deactivated_at AS "deactivatedAt",
            CASE WHEN $2 THEN u.totp_enabled_at IS NOT NULL END AS "twoFactor",
            (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id) AS leads,
            (SELECT count(*)::int FROM call_logs c WHERE c.user_id = u.id AND c.created_at >= $3) AS "callsToday",
            (SELECT max(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS "lastSeenAt"
       FROM users u LEFT JOIN teams t ON t.id = u.team_id
      WHERE u.company_id = $1 AND (u.active OR ($4 AND $5)) AND ($6::uuid[] IS NULL OR u.id = ANY($6::uuid[]))
      ORDER BY u.active DESC, u.created_at`,
    [user.companyId, admin || manager, since, admin, sp.get('all') === '1', ids]);
  const team = rows.map(({ saved, ...m }) => (admin || manager ? { ...m, perms: permissionsFor(m.role, saved ?? {}), custom: saved ?? {} } : m));
  const { rows: [{ count }] } = await query('SELECT count(*)::int AS count FROM users WHERE company_id = $1 AND active', [user.companyId]);
  return json({ team, seats: user.access.seats, used: count });
});

// Owners and admins add a teammate: POST { name, email, password, role: agent | manager | admin, teamId? }.
// They get an email to confirm their address; the admin shares the starting password with them. Only active people take a seat.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const name = text(body?.name, 120);
  const email = text(body?.email, 254).toLowerCase();
  const role = ['admin', 'manager'].includes(body?.role) ? body.role : 'agent';
  if (!name) return fail('Enter their name.');
  if (!validEmail(email)) return fail('Enter a valid email address.');
  const pwProblem = passwordProblem(body?.password, await companySecurity(user.companyId));
  if (pwProblem) return fail(pwProblem.replace('a password', 'a starting password'));
  let teamId = null;
  if (body?.teamId) {
    if (!isId(body.teamId) || !(await query('SELECT 1 FROM teams WHERE id = $1 AND company_id = $2', [body.teamId, user.companyId])).rows.length) return fail('That team was not found.');
    teamId = body.teamId;
  }
  const hash = await hashPassword(body.password);
  const result = await transaction(async q => {
    await q('SELECT id FROM companies WHERE id = $1 FOR UPDATE', [user.companyId]);
    const { rows: [{ count }] } = await q('SELECT count(*)::int AS count FROM users WHERE company_id = $1 AND active', [user.companyId]);
    if (count >= user.access.seats) return { full: true };
    const { rows } = await q(
      `INSERT INTO users (company_id, name, email, password_hash, role, team_id) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, role, email`,
      [user.companyId, name, email, hash, role, teamId],
    );
    return { member: rows[0] };
  });
  if (result.full) return fail(`All ${user.access.seats} seats are in use. Add seats on the Plan & billing page, or switch someone off.`, 402);
  if (!result.member) return fail('Someone already uses this email.', 409);
  audit(user, 'team.add', `${name} (${email}) as ${role}`, result.member.id);
  // The account works even if the email can't go out right now.
  const base = emailLinkBase(request);
  const emailed = Boolean(base && (await sendTeamEmail(result.member, user, base).catch(() => null))?.ok);
  return json({ member: { ...result.member, leads: 0, callsToday: 0, active: true }, emailed }, 201);
}, { auth: 'admin', requires: 'team' });
