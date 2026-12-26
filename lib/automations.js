import 'server-only';
import { after } from 'next/server';
import { query } from './db';
import { text } from './api';
import { companyContext, pickAssignee } from './assign';
import { CLOSED_TYPES, namesOfType, setupOf, stageNames } from './industries';
import { ACTIONS, TASK_KINDS, TRIGGERS } from './automation-kinds';
import { cleanTags } from './leads';
import { createTask } from './tasks';
import { findTemplate, leadForSending, sendToLead } from './messaging';
import { fireWebhooks, leadPayload } from './webhooks';
import { fillTemplate } from './placeholders';
import { isId } from './sales';

const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

// ---------- checking what an admin saved ----------
// Returns { trigger, actions } or { error }. Ids are checked against the company.
export async function cleanAutomation(user, body) {
  const t = body?.trigger ?? {};
  if (!TRIGGERS.some(x => x.type === t.type)) return { error: 'Choose what starts this automation.' };
  const { stages } = setupOf(user);
  const trigger = { type: t.type };
  if (t.type === 'lead_created') trigger.source = text(t.source ?? '', 60);
  if (t.type === 'stage_changed') {
    if (t.stage && !stageNames(stages).includes(t.stage)) return { error: 'Choose a stage.' };
    trigger.stage = t.stage || '';
  }
  if (t.type === 'no_answer') { trigger.count = int(t.count, 1, 20); if (!trigger.count) return { error: 'Choose how many unanswered calls (1–20).' }; }
  if (t.type === 'callback_missed') { trigger.minutes = int(t.minutes, 5, 1440); if (!trigger.minutes) return { error: 'Choose how many minutes late (5–1440).' }; }
  if (t.type === 'idle') { trigger.days = int(t.days, 1, 90); if (!trigger.days) return { error: 'Choose how many days (1–90).' }; }

  const list = Array.isArray(body?.actions) ? body.actions.slice(0, 8) : [];
  if (!list.length) return { error: 'Add at least one thing to do.' };
  const actions = [];
  const member = async id => isId(id) && (await query('SELECT 1 FROM users WHERE id = $1 AND company_id = $2', [id, user.companyId])).rows.length > 0;
  for (const a of list) {
    if (!ACTIONS.some(x => x.type === a?.type)) return { error: 'One of the steps is not known.' };
    const out = { type: a.type };
    if (a.type === 'send_message') {
      if (!(await findTemplate(user.companyId, a.templateId))) return { error: 'Choose a template to send.' };
      out.templateId = a.templateId;
    }
    if (a.type === 'create_task') {
      out.title = text(a.title, 200); if (!out.title) return { error: 'Say what the task is.' };
      out.kind = TASK_KINDS.some(([id]) => id === a.kind) ? a.kind : 'call';
      out.dueMinutes = int(a.dueMinutes ?? 0, 0, 43200) ?? 0;
      out.assignTo = a.assignTo === 'lead_owner' || !a.assignTo ? 'lead_owner' : (await member(a.assignTo)) ? a.assignTo : null;
      if (!out.assignTo) return { error: 'Choose who gets the task.' };
    }
    if (a.type === 'assign') {
      if (a.userId !== 'round_robin' && !(await member(a.userId))) return { error: 'Choose who gets the lead.' };
      out.userId = a.userId;
    }
    if (a.type === 'add_tag') { out.tag = cleanTags([a.tag])[0]; if (!out.tag) return { error: 'Type the tag to add.' }; }
    if (a.type === 'move_stage') { if (!stageNames(stages).includes(a.stage)) return { error: 'Choose the stage to move to.' }; out.stage = a.stage; }
    if (a.type === 'notify_manager') out.text = text(a.text, 200) || 'Please look at this lead.';
    if (a.type === 'start_sequence') {
      if (!isId(a.sequenceId) || !(await query('SELECT 1 FROM sequences WHERE id = $1 AND company_id = $2', [a.sequenceId, user.companyId])).rows.length) return { error: 'Choose a drip sequence.' };
      out.sequenceId = a.sequenceId;
    }
    actions.push(out);
  }
  return { trigger, actions };
}

// ---------- running ----------
function matches(trigger, lead, data) {
  if (trigger.type === 'lead_created') return !trigger.source || String(lead.source ?? '').toLowerCase().includes(trigger.source.toLowerCase());
  if (trigger.type === 'stage_changed') return !trigger.stage || data.to === trigger.stage;
  if (trigger.type === 'no_answer') return data.count === trigger.count;
  return true;
}

async function logRun(companyId, { automationId = null, sequenceId = null, leadId, ok, detail }) {
  await query('INSERT INTO automation_runs (company_id, automation_id, sequence_id, lead_id, ok, detail) VALUES ($1, $2, $3, $4, $5, $6)',
    [companyId, automationId, sequenceId, leadId, ok, String(detail).slice(0, 500)]).catch(() => {});
}

async function runAction(ctx, rule, action, lead, depth) {
  const companyId = ctx.companyId;
  switch (action.type) {
    case 'send_message': {
      const template = await findTemplate(companyId, action.templateId);
      if (!template) return { ok: false, detail: 'Template was deleted' };
      const r = await sendToLead(companyId, lead, { channel: template.channel, template, automationId: rule.id });
      return r.ok ? { ok: true, detail: `Sent “${template.name}” by ${template.channel}` } : { ok: false, detail: `Could not send “${template.name}”: ${r.error}` };
    }
    case 'create_task': {
      const userId = action.assignTo === 'lead_owner' ? lead.assignedTo ?? ctx.ownerId : ctx.members.includes(action.assignTo) ? action.assignTo : ctx.ownerId;
      const title = fillTemplate(action.title, { lead, agent: { name: lead.agentName, phone: lead.agentPhone }, company: lead.companyName });
      await createTask(companyId, { userId, leadId: lead.id, kind: action.kind, title, dueAt: new Date(Date.now() + action.dueMinutes * 6e4) });
      return { ok: true, detail: `Task “${title}”` };
    }
    case 'assign': {
      const to = action.userId === 'round_robin'
        ? await pickAssignee({ ...ctx, assignRules: [], assignMode: 'round_robin', assignPool: ctx.assignPool?.length ? ctx.assignPool : ctx.members }, lead)
        : ctx.members.includes(action.userId) ? action.userId : null;
      if (!to) return { ok: false, detail: 'That person has left the team' };
      await query('UPDATE leads SET assigned_to = $3, updated_at = now() WHERE id = $1 AND company_id = $2', [lead.id, companyId, to]);
      return { ok: true, detail: 'Assigned' };
    }
    case 'add_tag': {
      const tags = cleanTags([...(lead.tags ?? []), action.tag]);
      await query('UPDATE leads SET tags = $3::jsonb, updated_at = now() WHERE id = $1 AND company_id = $2', [lead.id, companyId, JSON.stringify(tags)]);
      return { ok: true, detail: `Tagged ${action.tag}` };
    }
    case 'move_stage': {
      if (!stageNames(setupOf(ctx).stages).includes(action.stage)) return { ok: false, detail: `Stage ${action.stage} no longer exists` };
      if (lead.status === action.stage) return { ok: true, detail: `Already in ${action.stage}` };
      await query('UPDATE leads SET status = $3, updated_at = now() WHERE id = $1 AND company_id = $2', [lead.id, companyId, action.stage]);
      fireWebhooks(companyId, 'lead.stage_changed', { ...leadPayload(lead), from: lead.status, to: action.stage, by: `Automation: ${rule.name}` });
      await runAutomations(companyId, 'stage_changed', { leadId: lead.id, data: { from: lead.status, to: action.stage }, depth: depth + 1 });
      return { ok: true, detail: `Moved to ${action.stage}` };
    }
    case 'notify_manager': {
      const { rows: admins } = await query(`SELECT id FROM users WHERE company_id = $1 AND role IN ('owner', 'admin')`, [companyId]);
      for (const a of admins) {
        await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
          [companyId, a.id, lead.id, `${lead.name}: ${action.text}`.slice(0, 300)]);
      }
      return { ok: true, detail: `Alerted ${admins.length} admin${admins.length === 1 ? '' : 's'}` };
    }
    case 'start_sequence': {
      const r = await enroll(companyId, action.sequenceId, lead.id);
      return r.ok ? { ok: true, detail: `Started drip “${r.name}”` } : { ok: false, detail: r.error };
    }
    default: return { ok: false, detail: 'Unknown step' };
  }
}

// Runs every switched-on rule for this trigger on one lead. `key` makes a rule run once per occasion
// (time-based triggers); a rule that moves the stage can start others, up to 3 deep.
export async function runAutomations(companyId, type, { leadId, data = {}, key = null, only = null, depth = 0 }) {
  if (depth > 2 || !isId(leadId)) return 0;
  // Only for companies with the automation add-on switched on.
  const { rows: rules } = await query(
    `SELECT id, name, trigger, actions FROM automations WHERE company_id = $1 AND EXISTS (SELECT 1 FROM companies c WHERE c.id = $1 AND c.automations_on AND c.blocked_at IS NULL) AND enabled AND trigger->>'type' = $2 AND ($3::uuid IS NULL OR id = $3) ORDER BY created_at`,
    [companyId, type, only]);
  if (!rules.length) return 0;
  const ctx = await companyContext(companyId);
  if (!ctx) return 0;
  let ran = 0;
  for (const rule of rules) {
    let lead = await leadForSending(companyId, leadId);
    if (!lead || !matches(rule.trigger, lead, data)) continue;
    if (key) {
      const { rows } = await query('INSERT INTO automation_hits (automation_id, lead_id, key) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1', [rule.id, leadId, key]);
      if (!rows.length) continue;
    }
    const notes = [];
    let ok = true;
    for (const action of rule.actions) {
      try {
        const r = await runAction(ctx, rule, action, lead, depth);
        notes.push(r.detail); ok &&= r.ok;
      } catch (e) { console.error('automation', e); notes.push('Something went wrong'); ok = false; }
      lead = (await leadForSending(companyId, leadId)) ?? lead;
    }
    await query('UPDATE automations SET runs = runs + 1, last_run_at = now() WHERE id = $1', [rule.id]);
    await logRun(companyId, { automationId: rule.id, leadId, ok, detail: notes.join(' · ') });
    ran++;
  }
  return ran;
}

// Same as runAutomations, after the response has gone out. Never throws.
export function fireAutomations(companyId, type, opts) {
  const run = () => runAutomations(companyId, type, opts).catch(e => console.error('automation', e));
  try { after(run); } catch { run(); }
}

// ---------- drip sequences ----------
export function cleanSteps(input) {
  if (!Array.isArray(input) || !input.length) return { error: 'Add at least one message.' };
  if (input.length > 10) return { error: 'A sequence can have up to 10 messages.' };
  const steps = input.map(s => ({ day: int(s?.day, 0, 365), templateId: s?.templateId })).sort((a, b) => a.day - b.day);
  if (steps.some(s => s.day === null)) return { error: 'Each message needs a day between 0 and 365.' };
  return { steps };
}

// Puts a lead on a sequence (or restarts it if it had finished or stopped).
export async function enroll(companyId, sequenceId, leadId) {
  const { rows: [seq] } = await query('SELECT s.name, s.steps, s.enabled, (c.automations_on AND c.blocked_at IS NULL) AS "on" FROM sequences s JOIN companies c ON c.id = s.company_id WHERE s.id = $1 AND s.company_id = $2', [sequenceId, companyId]);
  if (!seq) return { ok: false, error: 'Drip sequence was deleted' };
  if (!seq.on) return { ok: false, error: 'Automation is not switched on' };
  if (!seq.enabled) return { ok: false, error: `Drip “${seq.name}” is switched off` };
  const first = seq.steps[0];
  if (!first) return { ok: false, error: `Drip “${seq.name}” has no messages` };
  const { rows } = await query(
    `INSERT INTO enrollments (company_id, sequence_id, lead_id, step, next_at, status, started_at) VALUES ($1, $2, $3, 0, now() + make_interval(days => $4::int), 'active', now())
     ON CONFLICT (sequence_id, lead_id) DO UPDATE SET step = 0, next_at = EXCLUDED.next_at, status = 'active', stop_reason = NULL, started_at = now()
       WHERE enrollments.status <> 'active'
     RETURNING id`, [companyId, sequenceId, leadId, first.day]);
  return rows.length ? { ok: true, name: seq.name } : { ok: true, name: seq.name + ' (already running)' };
}

// Sends drip messages that are due. Each enrollment is claimed first, so two runs never send the same step.
export async function processDrips(limit = 50) {
  const { rows } = await query(
    `UPDATE enrollments SET next_at = now() + interval '10 minutes'
      WHERE id IN (SELECT id FROM enrollments WHERE status = 'active' AND next_at <= now() ORDER BY next_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING id, company_id AS "companyId", sequence_id AS "sequenceId", lead_id AS "leadId", step, started_at AS "startedAt"`, [limit]);
  let sent = 0;
  // One at a time, each on its own: a message that fails is tried again in ten minutes and never holds up the others.
  for (const e of rows) try {
    const { rows: [seq] } = await query('SELECT s.name, s.steps, s.enabled, (c.automations_on AND c.blocked_at IS NULL) AS "on" FROM sequences s JOIN companies c ON c.id = s.company_id WHERE s.id = $1', [e.sequenceId]);
    // Stopped, not paused: switching the add-on on months later must not send old messages.
    if (seq && !seq.on) {
      await query(`UPDATE enrollments SET status = 'stopped', stop_reason = 'Automation is not switched on', next_at = NULL WHERE id = $1`, [e.id]);
      continue;
    }
    const step = seq?.steps?.[e.step];
    const lead = await leadForSending(e.companyId, e.leadId);
    if (!seq || !seq.enabled || !step || !lead) {
      await query(`UPDATE enrollments SET status = 'stopped', stop_reason = $2, next_at = NULL WHERE id = $1`, [e.id, !seq?.enabled ? 'Sequence switched off' : 'Nothing left to send']);
      continue;
    }
    const template = await findTemplate(e.companyId, step.templateId);
    const r = template ? await sendToLead(e.companyId, lead, { channel: template.channel, template, automatic: true }) : { ok: false, error: 'Template was deleted' };
    if (r.blocked) {
      await query(`UPDATE enrollments SET status = 'stopped', stop_reason = $2, next_at = NULL WHERE id = $1`, [e.id, r.error.replace('Not sent: ', 'Stopped: ')]);
      await logRun(e.companyId, { sequenceId: e.sequenceId, leadId: e.leadId, ok: false, detail: `Drip “${seq.name}”: ${r.error}` });
      continue;
    }
    await logRun(e.companyId, { sequenceId: e.sequenceId, leadId: e.leadId, ok: r.ok,
      detail: `Drip “${seq.name}”, message ${e.step + 1}: ${r.ok ? `sent “${template.name}”` : r.error}` });
    if (r.ok) sent++;
    const next = seq.steps[e.step + 1];
    if (next) {
      const at = Math.max(new Date(e.startedAt).getTime() + next.day * 864e5, Date.now() + 6e4);
      await query('UPDATE enrollments SET step = step + 1, next_at = $2 WHERE id = $1 AND status = \'active\'', [e.id, new Date(at)]);
    } else {
      await query(`UPDATE enrollments SET status = 'done', next_at = NULL WHERE id = $1 AND status = 'active'`, [e.id]);
    }
  } catch (error) { console.error('drip', e.id, error); }
  return sent;
}

// Stops a lead's drips that stop on a reply.
export async function stopOnReply(leadId) {
  await query(`UPDATE enrollments e SET status = 'stopped', stop_reason = 'Lead replied', next_at = NULL
                 FROM sequences s WHERE s.id = e.sequence_id AND s.stop_on_reply AND e.lead_id = $1 AND e.status = 'active'`, [leadId]);
}

// ---------- time-based triggers ----------
// Missed callbacks and idle leads, for every company with such a rule. Each (rule, lead, occasion) runs once.
export async function processTimeTriggers(limit = 100) {
  const { rows: rules } = await query(
    `SELECT a.id, a.company_id AS "companyId", a.trigger, c.industry, c.stages FROM automations a JOIN companies c ON c.id = a.company_id
      WHERE a.enabled AND c.automations_on AND c.blocked_at IS NULL AND a.trigger->>'type' IN ('callback_missed', 'idle')`);
  let ran = 0;
  for (const rule of rules) {
    const closed = namesOfType(setupOf(rule).stages, ...CLOSED_TYPES);
    let leads;
    if (rule.trigger.type === 'callback_missed') {
      ({ rows: leads } = await query(
        `SELECT l.id, 'cb:' || to_char(l.next_call_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') AS key FROM leads l
          WHERE l.company_id = $1 AND l.next_call_at < now() - make_interval(mins => $2::int) AND l.next_call_at > now() - interval '3 days'
            AND NOT (l.status = ANY($3::text[]))
            AND NOT EXISTS (SELECT 1 FROM call_logs c WHERE c.lead_id = l.id AND c.created_at >= l.next_call_at - interval '30 minutes')
            AND NOT EXISTS (SELECT 1 FROM automation_hits h WHERE h.automation_id = $4 AND h.lead_id = l.id
                              AND h.key = 'cb:' || to_char(l.next_call_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI'))
          LIMIT $5`, [rule.companyId, rule.trigger.minutes, closed, rule.id, limit]));
    } else {
      ({ rows: leads } = await query(
        `SELECT l.id, 'idle:' || to_char(GREATEST(l.updated_at, l.created_at), 'YYYY-MM-DD') AS key FROM leads l
          WHERE l.company_id = $1 AND GREATEST(l.updated_at, l.created_at) < now() - make_interval(days => $2::int)
            AND NOT (l.status = ANY($3::text[]))
            AND NOT EXISTS (SELECT 1 FROM call_logs c WHERE c.lead_id = l.id AND c.created_at > now() - make_interval(days => $2::int))
            AND NOT EXISTS (SELECT 1 FROM automation_hits h WHERE h.automation_id = $4 AND h.lead_id = l.id
                              AND h.key = 'idle:' || to_char(GREATEST(l.updated_at, l.created_at), 'YYYY-MM-DD'))
          LIMIT $5`, [rule.companyId, rule.trigger.days, closed, rule.id, limit]));
    }
    for (const l of leads) ran += await runAutomations(rule.companyId, rule.trigger.type, { leadId: l.id, key: l.key, only: rule.id });
  }
  return ran;
}
