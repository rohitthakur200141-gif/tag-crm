import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { applyRetention, retentionDue } from '@/lib/privacy';
import { DEFAULT_NOTICE, RETENTION_ACTIONS, RETENTION_MONTHS, privacyOf } from '@/lib/security-rules';

const company = async id => (await query('SELECT id, name, industry, stages, fields, privacy FROM companies WHERE id = $1', [id])).rows[0];

// GET: privacy settings, with how many leads have consent, DND or are due for removal. Owners and admins.
export const GET = route(async ({ user }) => {
  const c = await company(user.companyId);
  const p = privacyOf(c.privacy);
  const { rows: [counts] } = await query(
    `SELECT count(*) FILTER (WHERE consent = 'given' AND anonymised_at IS NULL)::int AS given,
            count(*) FILTER (WHERE consent = 'withdrawn' AND anonymised_at IS NULL)::int AS withdrawn,
            count(*) FILTER (WHERE consent IS NULL AND anonymised_at IS NULL)::int AS unknown,
            count(*) FILTER (WHERE dnd AND anonymised_at IS NULL)::int AS dnd,
            count(*) FILTER (WHERE anonymised_at IS NOT NULL)::int AS removed,
            (SELECT count(*)::int FROM dnd_numbers WHERE company_id = $1) AS "dndList"
       FROM leads WHERE company_id = $1`, [user.companyId]);
  const due = p.retentionAction === 'off' ? 0 : (await retentionDue({ ...c, privacy: { ...p } }, 5000)).ids.length;
  return json({ privacy: { ...p, defaultNotice: DEFAULT_NOTICE }, counts, due });
}, { auth: 'admin', anyPlan: true });

// PATCH { notice?, retentionAction?, retentionMonths? }
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const c = await company(user.companyId);
  const p = privacyOf(c.privacy);
  const next = { ...(c.privacy ?? {}) };
  if (body.notice !== undefined) {
    const n = String(body.notice ?? '').trim();
    if (n.length > 600) return fail('Keep the notice under 600 characters.');
    next.notice = n || DEFAULT_NOTICE;
  }
  if (body.retentionAction !== undefined) {
    if (!RETENTION_ACTIONS.some(a => a.id === body.retentionAction)) return fail('Choose what to do with old lost leads.');
    next.retentionAction = body.retentionAction;
  }
  if (body.retentionMonths !== undefined) {
    if (!RETENTION_MONTHS.includes(Number(body.retentionMonths))) return fail('Choose how many months.');
    next.retentionMonths = Number(body.retentionMonths);
  }
  next.retentionRanOn = null; // run again with the new setting
  await query('UPDATE companies SET privacy = $2::jsonb WHERE id = $1', [user.companyId, JSON.stringify(next)]);
  const after = privacyOf(next);
  const what = [];
  if (after.notice !== p.notice) what.push('form notice');
  if (after.retentionAction !== p.retentionAction || after.retentionMonths !== p.retentionMonths)
    what.push(`old lost leads: ${RETENTION_ACTIONS.find(a => a.id === after.retentionAction).label.toLowerCase()}${after.retentionAction === 'off' ? '' : ` after ${after.retentionMonths} months`}`);
  if (what.length) audit(user, 'privacy.change', what.join('; '));
  return json({ privacy: after });
}, { auth: 'admin', anyPlan: true });

// POST { action: 'retention' }: apply the retention rule now instead of waiting for tonight.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  if (body.action !== 'retention') return fail('Unknown action.');
  const c = await company(user.companyId);
  if (privacyOf(c.privacy).retentionAction === 'off') return fail('Choose what to do with old lost leads first.');
  const done = await applyRetention(c, user);
  return json({ done });
}, { auth: 'admin', requires: 'active' });
