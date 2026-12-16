import { query, transaction } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { cleanDealStages, cleanReasons, dealSetupOf } from '@/lib/deals';

// GET: deal stages, lost reasons, and how many open deals sit in each stage.
export const GET = route(async ({ user }) => {
  const { rows } = await query(`SELECT stage, count(*)::int AS n FROM deals WHERE company_id = $1 AND status = 'open' GROUP BY stage`, [user.companyId]);
  return json({ setup: dealSetupOf(user), counts: Object.fromEntries(rows.map(r => [r.stage, r.n])) });
}, { anyPlan: true });

// PATCH { stages?: [{ name, chance, was? }], moves?: { removed: newStage }, reasons?: [text] }. Renames carry deals along.
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  const current = dealSetupOf(user);
  let stages = current.stages, reasons = current.reasons, map = {};
  if (body?.stages !== undefined) {
    const checked = cleanDealStages(body.stages);
    if (checked.error) return fail(checked.error);
    stages = checked.stages;
    const oldNames = current.stages.map(s => s.name), newNames = stages.map(s => s.name);
    body.stages.forEach((raw, i) => { if (oldNames.includes(raw?.was) && raw.was !== newNames[i]) map[raw.was] = newNames[i]; });
    const kept = new Set(body.stages.map(x => x?.was).filter(Boolean));
    for (const old of oldNames) {
      if (kept.has(old) || newNames.includes(old)) continue;
      map[old] = newNames.includes(body.moves?.[old]) ? body.moves[old] : newNames[0];
    }
  }
  if (body?.reasons !== undefined) {
    const checked = cleanReasons(body.reasons);
    if (checked.error) return fail(checked.error);
    reasons = checked.reasons;
  }
  const moved = await transaction(async q => {
    await q('UPDATE companies SET deal_stages = $2::jsonb, lost_reasons = $3::jsonb WHERE id = $1', [user.companyId, JSON.stringify(stages), JSON.stringify(reasons)]);
    const pairs = Object.entries(map).filter(([a, b]) => a !== b);
    if (!pairs.length) return 0;
    // Closed deals keep their history too: a renamed stage is renamed everywhere.
    const r = await q(`UPDATE deals d SET stage = m.new FROM unnest($2::text[], $3::text[]) AS m(old, new) WHERE d.company_id = $1 AND d.stage = m.old`,
      [user.companyId, pairs.map(p => p[0]), pairs.map(p => p[1])]);
    return r.rowCount ?? 0;
  });
  return json({ setup: { stages, reasons }, moved });
}, { auth: 'admin', anyPlan: true });
