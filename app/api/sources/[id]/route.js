import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanSource, cleanTags, teamMember } from '@/lib/leads';
import { newToken } from '@/lib/capture';
import { FORM_BASICS, SOURCE_KINDS } from '@/lib/sources';
import { setupOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { siteUrl } from '@/lib/site';
import { publicSource } from '@/lib/source-view';
import { isId } from '@/lib/sales';

async function own(user, id) {
  if (!isId(id)) return null;
  const { rows: [s] } = await query('SELECT * FROM lead_sources WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return s ?? null;
}

// GET: the source and what arrived lately.
export const GET = route(async ({ request, user, params }) => {
  const s = await own(user, params.id);
  if (!s) return fail('Lead source not found.', 404);
  const { rows: log } = await query(
    `SELECT id, outcome, lead_id AS "leadId", name, detail, created_at AS "at" FROM captures WHERE source_id = $1 ORDER BY created_at DESC LIMIT 30`, [s.id]);
  return json({ source: publicSource(s, siteUrl(request)), log });
}, { auth: 'admin', anyPlan: true });

// PATCH { name?, source?, tags?, assignTo?, enabled?, settings?, secrets?: { key: value }, newAddress?: true }
export const PATCH = route(async ({ request, user, params }) => {
  const s = await own(user, params.id);
  if (!s) return fail('Lead source not found.', 404);
  const b = await readBody(request) ?? {};
  const up = {};
  if (b.name !== undefined) { up.name = text(b.name, 80); if (!up.name) return fail('Give the source a name.'); }
  if (b.source !== undefined) up.source = cleanSource(b.source);
  if (b.tags !== undefined) up.tags = JSON.stringify(cleanTags(b.tags));
  if (b.enabled !== undefined) up.enabled = Boolean(b.enabled);
  if (b.assignTo !== undefined) {
    if (b.assignTo !== null && !(await teamMember(user, b.assignTo))) return fail('That team member was not found.');
    if (b.assignTo && !user.access.features.team) return fail(`Giving leads to teammates is part of the ${PLAN_NAMES.team} plan.`, 402);
    up.assign_to = b.assignTo;
  }
  if (b.settings !== undefined && s.kind === 'website') {
    const allowed = [...FORM_BASICS, ...setupOf(user).fields.map(f => f.label)];
    const st = b.settings ?? {};
    up.settings = JSON.stringify({
      title: text(st.title, 80) || 'Talk to us', intro: text(st.intro, 300), button: text(st.button, 30) || 'Send',
      thanks: text(st.thanks, 200) || 'Thank you! We’ll call you soon.',
      fields: (Array.isArray(st.fields) ? st.fields : []).filter(f => allowed.includes(f)).slice(0, 8),
      emailRequired: Boolean(st.emailRequired),
    });
  }
  if (b.secrets !== undefined) {
    const spec = SOURCE_KINDS[s.kind]?.secrets ?? {};
    const next = { ...(s.secrets ?? {}) };
    for (const [key, value] of Object.entries(b.secrets ?? {})) {
      if (!spec[key] || spec[key].auto) continue;
      const v = text(String(value ?? ''), 600);
      if (v) next[key] = v; else delete next[key];
    }
    up.secrets = JSON.stringify(next);
  }
  if (b.newAddress === true) up.token = newToken();
  const keys = Object.keys(up);
  if (keys.length) {
    const sets = keys.map((k, i) => `${k} = $${i + 3}${['tags', 'settings', 'secrets'].includes(k) ? '::jsonb' : ''}`).join(', ');
    await query(`UPDATE lead_sources SET ${sets} WHERE id = $1 AND company_id = $2`, [s.id, user.companyId, ...keys.map(k => up[k])]);
  }
  return json({ source: publicSource(await own(user, s.id), siteUrl(request)) });
}, { auth: 'admin', anyPlan: true });

// Leads that already came in stay.
export const DELETE = route(async ({ user, params }) => {
  const s = await own(user, params.id);
  if (!s) return fail('Lead source not found.', 404);
  await query('DELETE FROM lead_sources WHERE id = $1 AND company_id = $2', [s.id, user.companyId]);
  return json({ ok: true });
}, { auth: 'admin', anyPlan: true });
