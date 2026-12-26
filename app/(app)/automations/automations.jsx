'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, Modal, api, relativeTime, useSession, useStages, useToast } from '../../components/ui';
import { ACTIONS, DUE_CHOICES, TASK_KINDS, TRIGGERS, triggerLabel } from '@/lib/automation-kinds';
import { CHANNELS } from '@/lib/placeholders';
import { forgetMessaging } from '../lead-messages';
import ExpertServices from '../../components/expert-services';

// Ready-made rules to start from.
const RECIPES = [
  { name: 'Welcome every new lead', trigger: { type: 'lead_created', source: '' }, actions: [{ type: 'send_message', templateId: '' }, { type: 'create_task', title: 'Call {first_name} (new lead)', kind: 'call', dueMinutes: 0, assignTo: 'lead_owner' }] },
  { name: 'Alert the manager after 3 unanswered calls', trigger: { type: 'no_answer', count: 3 }, actions: [{ type: 'notify_manager', text: 'Did not answer 3 times. Try another number or a WhatsApp.' }, { type: 'add_tag', tag: 'Hard to reach' }] },
  { name: 'Missed callback → task', trigger: { type: 'callback_missed', minutes: 30 }, actions: [{ type: 'create_task', title: 'Missed callback: call {first_name} now', kind: 'call', dueMinutes: 0, assignTo: 'lead_owner' }] },
  { name: 'Wake up idle leads', trigger: { type: 'idle', days: 7 }, actions: [{ type: 'send_message', templateId: '' }, { type: 'add_tag', tag: 'Re-engaged' }] },
];

export default function Automations() {
  const user = useSession();
  const toast = useToast();
  const canWork = user.access.features.automation;
  const [data, setData] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [team, setTeam] = useState([]);
  const [editing, setEditing] = useState(null);
  const [drip, setDrip] = useState(null);

  const load = useCallback(() => api('/api/automations').then(setData).catch(e => { toast(e.message, true); setData(d => d ?? { rules: [], sequences: [], runs: [] }); }), [toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api('/api/templates').then(d => setTemplates(d.templates)).catch(() => {});
    api('/api/team').then(d => setTeam(d.team)).catch(() => {});
  }, []);
  const reload = () => { forgetMessaging(); load(); };

  async function toggle(kind, item) {
    try { await api(`/api/${kind}/${item.id}`, { method: 'PATCH', body: { enabled: !item.enabled } }); toast(item.enabled ? 'Switched off' : 'Switched on'); reload(); }
    catch (e) { toast(e.message, true); }
  }

  // The paid add-on isn't switched on for this company: prices and a quote request instead of the editor.
  if (!canWork) {
    const saved = (data?.rules.length ?? 0) + (data?.sequences.length ?? 0);
    return (
      <>
        <div className="page-head"><div>
          <div className="eyebrow">Messaging</div>
          <h1>Automations</h1>
          <p>Messages, tasks and alerts that happen by themselves. Our team sets it up for you, then switches it on here.</p>
        </div></div>
        {saved > 0 && <div className="notice info" style={{ marginBottom: 16 }}><Icon name="info" /><div className="grow">You have {saved} saved automation{saved === 1 ? '' : 's'}. {saved === 1 ? 'It is' : 'They are'} kept, but not running.</div></div>}
        <ExpertServices company={user.companyName} person={user} />
      </>
    );
  }

  const names = { templates: Object.fromEntries(templates.map(t => [t.id, t])), team: Object.fromEntries(team.map(t => [t.id, t.name])), seqs: Object.fromEntries((data?.sequences ?? []).map(s => [s.id, s.name])) };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Messaging</div>
          <h1>Automations</h1>
          <p>“When this happens, do that.” Send templates, make tasks, assign, tag and alert, without anyone remembering to.</p>
        </div>
        <div className="row-gap">
          <button className="btn" disabled={!canWork} onClick={() => setDrip({ steps: [{ day: 0, templateId: '' }, { day: 2, templateId: '' }, { day: 5, templateId: '' }], stopOnReply: true, stopOnStage: true })}><Icon name="bolt" />New drip</button>
          <button className="btn btn-primary" disabled={!canWork} onClick={() => setEditing({ trigger: { type: 'lead_created', source: '' }, actions: [{ type: 'send_message', templateId: '' }] })}><Icon name="plus" />New automation</button>
        </div>
      </div>

      {data?.scheduler === 'on-request' && (
        <div className="notice info" style={{ marginBottom: 16 }}><Icon name="info" /><div className="grow">
          Drips and timed rules (missed callbacks, idle leads) are checked every minute <b>while someone has TAG CRM open</b>. When it’s hosted, a timer (cron) will run them around the clock.
        </div></div>
      )}

      {data === null ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div> : (
        <div className="stack">
          <div className="card">
            <div className="card-head"><div className="head-ico"><Icon name="bolt" /></div><div className="grow"><h2>Rules</h2><span className="hint">Each runs once per lead for each occasion.</span></div></div>
            {data.rules.length === 0 ? (
              <div className="card-pad">
                <p className="hint" style={{ marginTop: 0 }}>No automations yet. Start from one of these:</p>
                <div className="recipe-grid">
                  {RECIPES.map(r => <button key={r.name} className="recipe" disabled={!canWork} onClick={() => setEditing(structuredClone(r))}><Icon name="spark" /><span><strong>{r.name}</strong><small>{triggerLabel(r.trigger)}</small></span></button>)}
                </div>
              </div>
            ) : (
              <ul className="rule-list">
                {data.rules.map(r => (
                  <li key={r.id} className={r.enabled ? '' : 'off'}>
                    <label className="switch-mini" title={r.enabled ? 'On' : 'Off'}><input type="checkbox" checked={r.enabled} disabled={!canWork} onChange={() => toggle('automations', r)} /><span /></label>
                    <button className="rule-main" onClick={() => canWork && setEditing(r)}>
                      <strong>{r.name}</strong>
                      <small><b>When</b> {describeTrigger(r.trigger)} <b>→</b> {r.actions.map(a => describeAction(a, names)).join(', then ')}</small>
                    </button>
                    <span className="rule-runs">{r.runs ? `${r.runs} run${r.runs === 1 ? '' : 's'}` : 'Not run yet'}{r.lastRunAt ? <small>last {relativeTime(r.lastRunAt)}</small> : null}</span>
                  </li>
                ))}
              </ul>
            )}
            {data.rules.length > 0 && canWork && <div className="card-pad recipe-row"><span className="hint">Ideas:</span>{RECIPES.map(r => <button key={r.name} className="chip t-violet" onClick={() => setEditing(structuredClone(r))}>{r.name}</button>)}</div>}
          </div>

          <div className="card">
            <div className="card-head"><div className="head-ico"><Icon name="mail" /></div><div className="grow"><h2>Drip sequences</h2><span className="hint">Messages on day 0, 2, 5… that stop when the lead replies or changes stage.</span></div></div>
            {data.sequences.length === 0 ? <Empty icon="bolt" title="No drips yet">Make one, then start it from a lead’s screen or from an automation (for example for every new lead).</Empty> : (
              <ul className="rule-list">
                {data.sequences.map(s => (
                  <li key={s.id} className={s.enabled ? '' : 'off'}>
                    <label className="switch-mini"><input type="checkbox" checked={s.enabled} disabled={!canWork} onChange={() => toggle('sequences', s)} /><span /></label>
                    <button className="rule-main" onClick={() => canWork && setDrip(s)}>
                      <strong>{s.name}</strong>
                      <small>{s.steps.map(st => `Day ${st.day}: ${names.templates[st.templateId]?.name ?? 'deleted template'}`).join(' · ')}</small>
                    </button>
                    <span className="rule-runs">{s.active} running<small>{s.total} started</small></span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="card-head"><div className="head-ico"><Icon name="clock" /></div><div className="grow"><h2>Recent activity</h2><span className="hint">What automations and drips did, newest first.</span></div></div>
            {data.runs.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>Nothing has run yet.</p> : (
              <ul className="run-list">
                {data.runs.map(r => (
                  <li key={r.id} className={r.ok ? '' : 'bad'}>
                    <Icon name={r.ok ? 'check' : 'alert'} size={14} />
                    <span className="grow"><strong>{r.ruleName ?? 'Drip'}</strong>{r.leadName ? ` · ${r.leadName}` : ''}<small>{r.detail}</small></span>
                    <span className="hint">{relativeTime(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {editing && <RuleEditor rule={editing} templates={templates} team={team} sequences={data?.sequences ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {drip && <DripEditor seq={drip} templates={templates} onClose={() => setDrip(null)} onSaved={() => { setDrip(null); reload(); }} />}
    </>
  );
}

function describeTrigger(t) {
  if (t.type === 'lead_created') return t.source ? `a new lead arrives from “${t.source}”` : 'a new lead arrives';
  if (t.type === 'stage_changed') return t.stage ? `a lead moves to ${t.stage}` : 'a lead changes stage';
  if (t.type === 'no_answer') return `a lead hasn’t answered ${t.count} time${t.count === 1 ? '' : 's'}`;
  if (t.type === 'callback_missed') return `a callback is ${t.minutes} min overdue`;
  if (t.type === 'idle') return `a lead is untouched for ${t.days} day${t.days === 1 ? '' : 's'}`;
  const label = triggerLabel(t);
  return label.charAt(0).toLowerCase() + label.slice(1);
}
function describeAction(a, n) {
  if (a.type === 'send_message') { const t = n.templates[a.templateId]; return t ? `send “${t.name}” (${CHANNELS[t.channel].label})` : 'send a deleted template'; }
  if (a.type === 'create_task') return `task “${a.title}”`;
  if (a.type === 'assign') return a.userId === 'round_robin' ? 'share out in turn' : `assign to ${n.team[a.userId] ?? 'someone'}`;
  if (a.type === 'add_tag') return `tag “${a.tag}”`;
  if (a.type === 'move_stage') return `move to ${a.stage}`;
  if (a.type === 'notify_manager') return 'alert admins';
  if (a.type === 'start_sequence') return `start drip “${n.seqs[a.sequenceId] ?? '?'}”`;
  return a.type;
}

function RuleEditor({ rule, templates, team, sequences, onClose, onSaved }) {
  const toast = useToast();
  const stages = useStages();
  const editing = Boolean(rule.id);
  const [name, setName] = useState(rule.name ?? '');
  const [trigger, setTrigger] = useState(rule.trigger);
  const [actions, setActions] = useState(rule.actions);
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const def = TRIGGERS.find(t => t.type === trigger.type);
  const setT = (k, v) => setTrigger(t => ({ ...t, [k]: v }));
  const setA = (i, patch) => setActions(list => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  async function save() {
    setBusy(true);
    try {
      const body = { name: name || def.label, trigger, actions };
      if (editing) await api(`/api/automations/${rule.id}`, { method: 'PATCH', body }); else await api('/api/automations', { method: 'POST', body });
      toast(editing ? 'Automation saved' : 'Automation is on');
      onSaved();
    } catch (e) { toast(e.message, true); setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await api(`/api/automations/${rule.id}`, { method: 'DELETE' }); toast('Automation deleted'); onSaved(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }

  if (askDelete) return (
    <Modal title={`Delete “${rule.name}”?`} onClose={() => setAskDelete(false)}>
      <p className="hint">It stops running. Messages it already sent stay on each lead.</p>
      <div className="row"><button className="btn" onClick={() => setAskDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={remove}><Icon name="trash" />Delete</button></div>
    </Modal>
  );

  return (
    <Modal title={editing ? 'Edit automation' : 'New automation'} onClose={busy ? undefined : onClose} wide>
      <div className="stack">
        <div className="field"><label className="label" htmlFor="au-name">Name</label>
          <input id="au-name" className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={def?.label} /></div>
        <div className="rule-box">
          <div className="rule-step-label">When</div>
          <select className="select" value={trigger.type} onChange={e => setTrigger({ type: e.target.value, ...{ no_answer: { count: 3 }, callback_missed: { minutes: 30 }, idle: { days: 7 } }[e.target.value] })} aria-label="Trigger">
            {TRIGGERS.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
          {def?.hint && <small className="hint">{def.hint}</small>}
          {trigger.type === 'lead_created' && <input className="input" value={trigger.source ?? ''} maxLength={60} onChange={e => setT('source', e.target.value)} placeholder="Only from this source (optional), e.g. Facebook" aria-label="Source" />}
          {trigger.type === 'stage_changed' && (
            <select className="select" value={trigger.stage ?? ''} onChange={e => setT('stage', e.target.value)} aria-label="Stage">
              <option value="">Any stage</option>{stages.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          )}
          {trigger.type === 'no_answer' && <NumberField label="unanswered calls" value={trigger.count} min={1} max={20} onChange={v => setT('count', v)} />}
          {trigger.type === 'callback_missed' && <NumberField label="minutes after the callback time" value={trigger.minutes} min={5} max={1440} onChange={v => setT('minutes', v)} />}
          {trigger.type === 'idle' && <NumberField label="days without a call or change" value={trigger.days} min={1} max={90} onChange={v => setT('days', v)} />}
        </div>

        {actions.map((a, i) => (
          <div className="rule-box" key={i}>
            <div className="rule-step-label">{i === 0 ? 'Do this' : 'Then'}{actions.length > 1 && <button className="icon-btn small" onClick={() => setActions(l => l.filter((_, j) => j !== i))} aria-label="Remove this step"><Icon name="x" size={14} /></button>}</div>
            <select className="select" value={a.type} onChange={e => setActions(l => l.map((x, j) => (j === i ? defaultAction(e.target.value) : x)))} aria-label="Action">
              {ACTIONS.map(x => <option key={x.type} value={x.type}>{x.label}</option>)}
            </select>
            {a.type === 'send_message' && (templates.length === 0 ? <small className="hint bad">Add a template first, on the Templates page.</small> : (
              <select className="select" value={a.templateId} onChange={e => setA(i, { templateId: e.target.value })} aria-label="Template">
                <option value="">Choose a template…</option>
                {Object.keys(CHANNELS).map(ch => <optgroup key={ch} label={CHANNELS[ch].label}>{templates.filter(t => t.channel === ch).map(t => <option key={t.id} value={t.id}>{t.name}{ch === 'whatsapp' && !t.waName ? ' (needs Meta approval to send by itself)' : ''}</option>)}</optgroup>)}
              </select>))}
            {a.type === 'create_task' && <>
              <input className="input" value={a.title} maxLength={200} onChange={e => setA(i, { title: e.target.value })} placeholder="e.g. Call {first_name} about the site visit" aria-label="Task" />
              <div className="rule-inline">
                <select className="select" value={a.kind} onChange={e => setA(i, { kind: e.target.value })} aria-label="Task type">{TASK_KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
                <select className="select" value={a.dueMinutes} onChange={e => setA(i, { dueMinutes: Number(e.target.value) })} aria-label="Due">{DUE_CHOICES.map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select>
                <select className="select" value={a.assignTo} onChange={e => setA(i, { assignTo: e.target.value })} aria-label="For">
                  <option value="lead_owner">Whoever has the lead</option>{team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </>}
            {a.type === 'assign' && (
              <select className="select" value={a.userId} onChange={e => setA(i, { userId: e.target.value })} aria-label="Assign to">
                <option value="">Choose…</option><option value="round_robin">Share out in turn (round robin)</option>{team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>)}
            {a.type === 'add_tag' && <input className="input" value={a.tag} maxLength={30} onChange={e => setA(i, { tag: e.target.value })} placeholder="e.g. Hot" aria-label="Tag" />}
            {a.type === 'move_stage' && (
              <select className="select" value={a.stage} onChange={e => setA(i, { stage: e.target.value })} aria-label="Stage"><option value="">Choose…</option>{stages.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}</select>)}
            {a.type === 'notify_manager' && <input className="input" value={a.text} maxLength={200} onChange={e => setA(i, { text: e.target.value })} placeholder="What should they know?" aria-label="Alert text" />}
            {a.type === 'start_sequence' && (sequences.length === 0 ? <small className="hint bad">Make a drip sequence first (New drip).</small> : (
              <select className="select" value={a.sequenceId} onChange={e => setA(i, { sequenceId: e.target.value })} aria-label="Drip"><option value="">Choose…</option>{sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>))}
          </div>
        ))}
        {actions.length < 8 && <button className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setActions(l => [...l, defaultAction('create_task')])}><Icon name="plus" />Add another step</button>}
      </div>
      <div className="row">
        {editing && <button className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={() => setAskDelete(true)}><Icon name="trash" />Delete</button>}
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : editing ? 'Save' : 'Switch it on'}</button>
      </div>
    </Modal>
  );
}

function defaultAction(type) {
  return { send_message: { type, templateId: '' }, create_task: { type, title: 'Call {first_name}', kind: 'call', dueMinutes: 0, assignTo: 'lead_owner' },
    assign: { type, userId: '' }, add_tag: { type, tag: '' }, move_stage: { type, stage: '' }, notify_manager: { type, text: '' }, start_sequence: { type, sequenceId: '' } }[type];
}

function NumberField({ label, value, min, max, onChange }) {
  return <label className="rule-inline num-field"><input className="input" type="number" min={min} max={max} value={value ?? ''} onChange={e => onChange(Number(e.target.value))} /><span>{label}</span></label>;
}

function DripEditor({ seq, templates, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(seq.id);
  const [name, setName] = useState(seq.name ?? '');
  const [steps, setSteps] = useState(seq.steps);
  const [stopOnReply, setStopOnReply] = useState(seq.stopOnReply ?? true);
  const [stopOnStage, setStopOnStage] = useState(seq.stopOnStage ?? true);
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const sendable = useMemo(() => templates, [templates]);
  const setS = (i, patch) => setSteps(l => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  async function save() {
    setBusy(true);
    try {
      const body = { name, steps, stopOnReply, stopOnStage };
      if (editing) await api(`/api/sequences/${seq.id}`, { method: 'PATCH', body }); else await api('/api/sequences', { method: 'POST', body });
      toast(editing ? 'Drip saved' : 'Drip added');
      onSaved();
    } catch (e) { toast(e.message, true); setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await api(`/api/sequences/${seq.id}`, { method: 'DELETE' }); toast('Drip deleted'); onSaved(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  if (askDelete) return (
    <Modal title={`Delete “${seq.name}”?`} onClose={() => setAskDelete(false)}>
      <p className="hint">Leads on it stop getting its messages.</p>
      <div className="row"><button className="btn" onClick={() => setAskDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={remove}><Icon name="trash" />Delete</button></div>
    </Modal>
  );

  return (
    <Modal title={editing ? 'Edit drip sequence' : 'New drip sequence'} onClose={busy ? undefined : onClose} wide>
      <div className="stack">
        <div className="field"><label className="label" htmlFor="dr-name">Name</label>
          <input id="dr-name" className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="e.g. New enquiry follow-up" autoFocus /></div>
        {templates.length === 0 && <div className="notice info"><Icon name="info" /><div className="grow">Add templates first, on the Templates page.</div></div>}
        {steps.map((s, i) => (
          <div className="drip-step" key={i}>
            <label className="rule-inline num-field"><span>Day</span><input className="input" type="number" min={0} max={365} value={s.day} onChange={e => setS(i, { day: Number(e.target.value) })} aria-label={`Day of message ${i + 1}`} /></label>
            <select className="select" value={s.templateId} onChange={e => setS(i, { templateId: e.target.value })} aria-label={`Template for message ${i + 1}`}>
              <option value="">Choose a template…</option>
              {Object.keys(CHANNELS).map(ch => <optgroup key={ch} label={CHANNELS[ch].label}>{sendable.filter(t => t.channel === ch).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}
            </select>
            {steps.length > 1 && <button className="icon-btn small" onClick={() => setSteps(l => l.filter((_, j) => j !== i))} aria-label={`Remove message ${i + 1}`}><Icon name="x" size={14} /></button>}
          </div>
        ))}
        {steps.length < 10 && <button className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setSteps(l => [...l, { day: (l.at(-1)?.day ?? 0) + 3, templateId: '' }])}><Icon name="plus" />Add a message</button>}
        <label className="check-row"><input type="checkbox" checked={stopOnReply} onChange={e => setStopOnReply(e.target.checked)} />Stop when the lead replies on WhatsApp</label>
        <label className="check-row"><input type="checkbox" checked={stopOnStage} onChange={e => setStopOnStage(e.target.checked)} />Stop when the lead changes stage</label>
        <p className="hint" style={{ margin: 0 }}>Day 0 goes right away; day 2 two days after the start, and so on. WhatsApp messages need Meta-approved templates to send by themselves.</p>
      </div>
      <div className="row">
        {editing && <button className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={() => setAskDelete(true)}><Icon name="trash" />Delete</button>}
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save drip'}</button>
      </div>
    </Modal>
  );
}
