import { query, transaction } from '@/lib/db';
import { INDUSTRIES, cleanFields, cleanStages, mapStages, newStage, setupOf } from '@/lib/industries';
import { route, json, fail, readBody } from '@/lib/api';
import { dealSetupOf } from '@/lib/deals';

// GET: how many leads sit in each stage (so the editor can warn before a stage is removed).
export const GET = route(async ({ user }) => {
  const { rows } = await query('SELECT status, count(*)::int AS n FROM leads WHERE company_id = $1 GROUP BY status', [user.companyId]);
  return json({ setup: setupOf(user), counts: Object.fromEntries(rows.map(r => [r.status, r.n])) });
}, { anyPlan: true });

// PATCH, owners and admins:
//   { industry, template: { stages: bool, fields: bool } }  switch industry; optionally take its stages
//                                                           (leads move to the stage of the same type) and add its fields
//   { stages: [{ name, type, color, was? }], moves?: { removedStage: newStage } }   edit stages; renames carry leads along
//   { fields: [{ label, type, options?, was? }] }            edit fields; renames carry saved values along
export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request);
  const current = setupOf(user);
  let industry = current.industry, stages = current.stages, fields = current.fields;
  let statusMap = null;     // old stage name -> new stage name, for every old stage that changes
  let fieldRenames = [];    // [old label, new label]

  if (body?.industry !== undefined) {
    if (!INDUSTRIES[body.industry]) return fail('Choose an industry.');
    industry = body.industry;
    const t = INDUSTRIES[industry];
    if (body.template?.stages) { statusMap = mapStages(current.stages, t.stages); stages = t.stages; }
    if (body.template?.fields) fields = [...fields, ...t.fields.filter(f => !fields.some(x => x.label.toLowerCase() === f.label.toLowerCase()))].slice(0, 25);
  }

  if (body?.stages !== undefined) {
    const checked = cleanStages(body.stages);
    if (checked.error) return fail(checked.error);
    const oldNames = current.stages.map(x => x.name);
    statusMap = {};
    body.stages.forEach((raw, i) => {
      const was = typeof raw?.was === 'string' && oldNames.includes(raw.was) ? raw.was : null;
      if (was && was !== checked.stages[i].name) statusMap[was] = checked.stages[i].name;
    });
    const kept = new Set(body.stages.map(x => x?.was).filter(Boolean));
    const newNames = checked.stages.map(x => x.name);
    for (const old of oldNames) {
      if (kept.has(old) || newNames.includes(old)) continue;
      const target = body.moves?.[old];
      statusMap[old] = newNames.includes(target) ? target : newStage(checked.stages);
    }
    stages = checked.stages;
  }

  if (body?.fields !== undefined) {
    const checked = cleanFields(body.fields);
    if (checked.error) return fail(checked.error);
    const oldLabels = current.fields.map(f => f.label);
    fieldRenames = body.fields.map((raw, i) => [raw?.was, checked.fields[i].label])
      .filter(([was, now]) => typeof was === 'string' && oldLabels.includes(was) && was !== now);
    fields = checked.fields;
  }

  const moved = await transaction(async q => {
    await q('UPDATE companies SET industry = $2, stages = $3::jsonb, fields = $4::jsonb WHERE id = $1',
      [user.companyId, industry, JSON.stringify(stages), JSON.stringify(fields)]);
    // Deal stages that came from the old industry stay as they are, so open deals keep their stage.
    if (industry !== current.industry) {
      const deals = dealSetupOf(user);
      await q(`UPDATE companies SET deal_stages = COALESCE(deal_stages, $2::jsonb), lost_reasons = COALESCE(lost_reasons, $3::jsonb) WHERE id = $1`,
        [user.companyId, JSON.stringify(deals.stages), JSON.stringify(deals.reasons)]);
    }
    let count = 0;
    const pairs = Object.entries(statusMap ?? {}).filter(([a, b]) => a !== b);
    if (pairs.length) {
      const args = [user.companyId, pairs.map(p => p[0]), pairs.map(p => p[1])];
      // One statement each, so swapping two names (A↔B) works.
      const r = await q(`UPDATE leads l SET status = m.new, updated_at = now() FROM unnest($2::text[], $3::text[]) AS m(old, new)
                          WHERE l.company_id = $1 AND l.status = m.old`, args);
      await q(`UPDATE call_logs c SET status = m.new FROM unnest($2::text[], $3::text[]) AS m(old, new)
                WHERE c.company_id = $1 AND c.status = m.old`, args);
      count = r.rowCount ?? 0;
    }
    for (const [was, now] of fieldRenames) {
      await q(`UPDATE leads SET details = (details - $2) || jsonb_build_object($3::text, details -> $2)
                WHERE company_id = $1 AND details ? $2 AND NOT details ? $3`, [user.companyId, was, now]);
    }
    return count;
  });
  return json({ setup: setupOf({ industry, stages, fields }), moved });
}, { auth: 'admin', anyPlan: true });
