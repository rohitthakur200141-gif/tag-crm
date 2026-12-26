import { applyDndList } from '@/lib/privacy';
import { transaction } from '@/lib/db';
import { isAdmin, leadsOthers } from '@/lib/auth';
import { assignable, cleanSource, cleanTags } from '@/lib/leads';
import { accountByName, cleanAccountName } from '@/lib/sales';
import { route, json, fail, readBody, text, cleanPhone, phoneKey, parseDate } from '@/lib/api';
import { newStage, setupOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { companyContext, pickAssignee } from '@/lib/assign';
import { fireWebhooks } from '@/lib/webhooks';

const MAX_ROWS = 5000;

// POST { leads: [{ name, phone, email?, details?: { column: value }, status?, nextCallAt?, history?: [...] }], assignTo?, source?, tags? }
// A "Source" or "Tags" column in the file fills those fields for its row (tags split on commas).
// Duplicate numbers (already in the company, or repeated in the file) are skipped.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const input = Array.isArray(body?.leads) ? body.leads : null;
  if (!input?.length) return fail('No leads to import.');
  if (input.length > MAX_ROWS) return fail(`Import up to ${MAX_ROWS} leads at a time.`);

  let owner = user.id;
  const auto = body.assignTo === 'auto';
  if (auto) {
    if (!isAdmin(user)) return fail('Only admins can share leads out.', 403);
  } else if (body.assignTo && body.assignTo !== user.id) {
    if (!leadsOthers(user)) return fail('Only admins and managers can assign leads to others.', 403);
    if (!user.access.features.team) return fail(`Assigning leads is part of the ${PLAN_NAMES.team} plan.`, 402);
    if (!(await assignable(user, body.assignTo))) return fail('You can assign only to active people in your team.');
    owner = body.assignTo;
  }
  if (body.assignTo === null && isAdmin(user)) owner = null;
  const { stages, fields } = setupOf(user);
  const startStage = newStage(stages);
  // A file's status column only counts if it names one of this company's stages (any capitalisation).
  const stageFor = v => stages.find(x => x.name.toLowerCase() === String(v ?? '').trim().toLowerCase())?.name;
  // Columns named like a custom field are saved under the field's exact name.
  const fieldFor = k => fields.find(x => x.label.toLowerCase() === k.toLowerCase())?.label ?? k;
  const source = cleanSource(body.source) || 'import';
  const commonTags = cleanTags(body.tags);
  const SOURCE_COL = /^(lead[ _-]?)?source$|^channel$/i;
  const TAGS_COL = /^(tags?|labels?)$/i;
  // A company column links the lead to that account (made if new). The value also stays in the lead's details.
  const ACCOUNT_COL = /^(company|company[ _-]?name|organi[sz]ation|organi[sz]ation[ _-]?name|firm|business[ _-]?name|account)$/i;
  const TITLE_COL = /^(job[ _-]?title|designation|title|role|position)$/i;

  const rows = [];
  let invalid = 0;
  for (const item of input) {
    const phone = cleanPhone(item?.phone);
    if (!phone) { invalid++; continue; }
    const status = stageFor(item.status) ?? startStage;
    const next = parseDate(item.nextCallAt) ?? null;
    const history = Array.isArray(item.history) ? item.history.slice(0, 200) : [];
    const email = text(item.email, 254) || null;
    const details = {};
    let rowSource = null, rowTags = [], accountName = '', jobTitle = '';
    if (item.details && typeof item.details === 'object') {
      for (const [k, v] of Object.entries(item.details).slice(0, 30)) {
        const key = text(k, 60), value = text(String(v ?? ''), 500);
        if (!key || !value) continue;
        if (SOURCE_COL.test(key)) rowSource = cleanSource(value);
        else if (TAGS_COL.test(key)) rowTags = value.split(/[,;|]/);
        else if (TITLE_COL.test(key)) jobTitle = value.slice(0, 80);
        else {
          if (ACCOUNT_COL.test(key)) accountName = cleanAccountName(value);
          details[fieldFor(key)] = value;
        }
      }
    }
    const tags = cleanTags([...commonTags, ...rowTags]);
    rows.push({ name: text(item.name, 160) || 'Unnamed lead', phone, key: phoneKey(phone), status, next, history, email,
      details: JSON.stringify(details), source: rowSource || source, tags: JSON.stringify(tags), accountName, jobTitle });
  }

  const added = await transaction(async q => {
    const { rows: inserted } = await q(
      `INSERT INTO leads (company_id, assigned_to, name, phone, phone_key, status, next_call_at, source, email, details, tags)
       SELECT $1, $2, t.name, t.phone, t.key, t.status, t.next, t.source, t.email, t.details::jsonb, t.tags::jsonb
         FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::timestamptz[], $8::text[], $9::text[], $10::text[], $11::text[]) WITH ORDINALITY
              AS t(name, phone, key, status, next, email, details, source, tags, n)
        WHERE NOT EXISTS (SELECT 1 FROM leads m WHERE m.company_id = $1 AND t.key = ANY(m.alt_keys))
        ORDER BY t.n
       ON CONFLICT (company_id, phone_key) DO NOTHING
       RETURNING id, phone_key`,
      [user.companyId, owner, rows.map(r => r.name), rows.map(r => r.phone), rows.map(r => r.key),
        rows.map(r => r.status), rows.map(r => r.next), rows.map(r => r.email), rows.map(r => r.details),
        rows.map(r => r.source), rows.map(r => r.tags)],
    );
    // Carry over call history (used when moving records from the old browser-only pilot).
    const idByKey = new Map(inserted.map(r => [r.phone_key, r.id]));
    const logs = [];
    for (const r of rows) {
      const leadId = idByKey.get(r.key);
      if (!leadId) continue;
      idByKey.delete(r.key);
      for (const h of r.history) {
        const time = parseDate(h?.time);
        if (!time) continue;
        logs.push([leadId, stageFor(h.status) ?? startStage, text(h.notes, 5000), parseDate(h.when) ?? null, time]);
      }
    }
    if (logs.length) {
      await q(
        `INSERT INTO call_logs (company_id, lead_id, user_id, status, notes, next_call_at, created_at)
         SELECT $1, t.lead, $2, t.status, t.notes, t.next, t.at
           FROM unnest($3::uuid[], $4::text[], $5::text[], $6::timestamptz[], $7::timestamptz[]) AS t(lead, status, notes, next, at)`,
        [user.companyId, user.id, ...[0, 1, 2, 3, 4].map(i => logs.map(l => l[i]))],
      );
    }
    // Link new leads to their accounts and save job titles.
    const accountIds = new Map();
    const links = [];
    const ids = new Map(inserted.map(r => [r.phone_key, r.id]));
    for (const r of rows) {
      const leadId = ids.get(r.key);
      if (!leadId || (!r.accountName && !r.jobTitle)) continue;
      ids.delete(r.key);
      let accountId = null;
      if (r.accountName) {
        const k = r.accountName.toLowerCase();
        if (!accountIds.has(k)) accountIds.set(k, await accountByName(user, r.accountName, q));
        accountId = accountIds.get(k);
      }
      links.push([leadId, accountId, r.jobTitle || null]);
    }
    if (links.length) {
      await q(`UPDATE leads l SET account_id = COALESCE(t.account, l.account_id), job_title = COALESCE(t.title, l.job_title)
                 FROM unnest($2::uuid[], $3::uuid[], $4::text[]) AS t(id, account, title) WHERE l.id = t.id AND l.company_id = $1`,
        [user.companyId, links.map(x => x[0]), links.map(x => x[1]), links.map(x => x[2])]);
    }
    // Share the new leads out using the company's auto-assign rules.
    if (auto && inserted.length) {
      const ctx = await companyContext(user.companyId, q);
      const byKey = new Map(rows.map(r => [r.key, r]));
      const ids = [], owners = [];
      for (const ins of inserted) {
        const r = byKey.get(ins.phone_key);
        ids.push(ins.id);
        owners.push(await pickAssignee(ctx, { name: r.name, source: r.source, details: JSON.parse(r.details) }, { q }));
      }
      await q(`UPDATE leads l SET assigned_to = t.owner FROM unnest($2::uuid[], $3::uuid[]) AS t(id, owner) WHERE l.id = t.id AND l.company_id = $1`, [user.companyId, ids, owners]);
    }
    return inserted.map(r => r.id);
  });

  if (added.length) {
    fireWebhooks(user.companyId, 'leads.imported', { count: added.length, source, by: user.name, leadIds: added.slice(0, 1000) });
  }
  if (added.length) await applyDndList(user.companyId);
  return json({ added: added.length, firstId: added[0] ?? null, duplicates: rows.length - added.length, invalid }, 201);
}, { requires: 'active' });
