'use client';
import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/icons';
import { Modal, api, leadsOthers, relativeTime, useSession, useToast } from '../components/ui';
import { TASK_KINDS } from '@/lib/automation-kinds';
import ClashNotice from './clash';

const toInput = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const QUICK = [['In 1 hour', () => new Date(Date.now() + 36e5)], ['This evening', () => (at(0, 18) > new Date() ? at(0, 18) : at(1, 18))], ['Tomorrow 11 AM', () => at(1, 11)], ['In 3 days', () => at(3, 11)]];
export const kindLabel = k => TASK_KINDS.find(([id]) => id === k)?.[1] ?? 'Task';

// Add or edit a task. `task` is an existing task or a draft like { leadId, leadName }.
export function TaskForm({ task, team = [], onClose, onSaved }) {
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const editing = Boolean(task?.id);
  const [form, setForm] = useState({
    title: task?.title ?? '', kind: task?.kind ?? 'call', due: toInput(task?.dueAt ? new Date(task.dueAt) : at(1, 11)), userId: task?.userId ?? user.id,
  });
  const [busy, setBusy] = useState(false);
  const [clash, setClash] = useState(null);
  const set = (k, v) => { setClash(null); setForm(f => ({ ...f, [k]: v })); };

  async function save(e, due = form.due) {
    e?.preventDefault();
    setBusy(true); setClash(null);
    const body = { title: form.title, kind: form.kind, dueAt: new Date(due).toISOString(), ...(admin ? { userId: form.userId } : {}),
      ...(!editing && task?.leadId ? { leadId: task.leadId } : {}), ...(!editing && task?.dealId ? { dealId: task.dealId } : {}) };
    try {
      const r = editing ? await api(`/api/tasks/${task.id}`, { method: 'PATCH', body }) : await api('/api/tasks', { method: 'POST', body });
      toast(editing ? 'Task saved' : 'Task added');
      onSaved(r.task);
    } catch (err) { if (err.data?.clash) setClash(err); else toast(err.message, true); setBusy(false); }
  }

  return (
    <Modal title={editing ? 'Edit task' : task?.leadName ? `Task for ${task.leadName}` : 'Add a task'} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="tk-title">What needs doing</label>
            <input id="tk-title" className="input" value={form.title} maxLength={200} onChange={e => set('title', e.target.value)} placeholder="e.g. Send the price sheet" autoFocus required /></div>
          <div className="full field"><span className="label">Type</span>
            <div className="chips-row">{TASK_KINDS.map(([id, label]) => <button key={id} type="button" className={'chip' + (form.kind === id ? ' on' : '')} onClick={() => set('kind', id)}>{label}</button>)}</div></div>
          <div className="full field"><label className="label" htmlFor="tk-due">Due</label>
            <div className="chips-row" style={{ marginBottom: 8 }}>{QUICK.map(([l, f]) => <button key={l} type="button" className="chip t-orange" onClick={() => set('due', toInput(f()))}>{l}</button>)}</div>
            <input id="tk-due" className="input" type="datetime-local" value={form.due} onChange={e => set('due', e.target.value)} required />
            <ClashNotice error={clash} onUse={iso => { const due = toInput(new Date(iso)); set('due', due); if (form.title.trim()) save(null, due); }} /></div>
          {admin && team.length > 1 && (
            <div className="full field"><label className="label" htmlFor="tk-who">For</label>
              <select id="tk-who" className="select" value={form.userId} onChange={e => set('userId', e.target.value)}>
                {team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' (you)' : ''}</option>)}
              </select></div>
          )}
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save task' : 'Add task'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function TaskRow({ task, onToggle, onOpen, showLead = true, showWho = false }) {
  const late = !task.doneAt && new Date(task.dueAt) < new Date();
  return (
    <li className={'task-row' + (task.doneAt ? ' done' : '') + (late ? ' late' : '')}>
      <button className={'task-check' + (task.doneAt ? ' on' : '')} onClick={() => onToggle(task)} aria-label={task.doneAt ? `Mark “${task.title}” not done` : `Mark “${task.title}” done`}><Icon name="check" size={14} /></button>
      <button className="task-main" onClick={() => onOpen?.(task)}>
        <strong>{task.title}</strong>
        <small>{kindLabel(task.kind)} · {task.doneAt ? `done ${relativeTime(task.doneAt)}` : `${late ? 'was due' : 'due'} ${relativeTime(task.dueAt)}`}
          {showLead && task.leadName ? ` · ${task.leadName}` : ''}{task.dealTitle ? ` · ${task.dealTitle}` : ''}{showWho && task.userName ? ` · ${task.userName}` : ''}</small>
      </button>
    </li>
  );
}

// Open tasks for one lead, on the lead screen.
export default function LeadTasks({ lead, canWork, team }) {
  const toast = useToast();
  const [tasks, setTasks] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => api(`/api/tasks?leadId=${lead.id}`).then(d => setTasks(d.tasks)).catch(() => setTasks([])), [lead.id]);
  useEffect(() => { load(); }, [load]);

  async function toggle(t) {
    try { await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { done: !t.doneAt } }); toast(t.doneAt ? 'Task reopened' : 'Task done'); load(); }
    catch (e) { toast(e.message, true); }
  }

  return (
    <div className="section">
      <div className="section-title"><Icon name="check" size={14} />Tasks {tasks?.length ? `(${tasks.length})` : ''}
        {canWork && <button className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => setEditing({ leadId: lead.id, leadName: lead.name })}>+ Add task</button>}</div>
      {tasks === null ? null : tasks.length === 0 ? <p className="hint">No open tasks for {lead.name.split(' ')[0]}.</p> : (
        <ul className="task-list">{tasks.map(t => <TaskRow key={t.id} task={t} showLead={false} showWho onToggle={toggle} onOpen={canWork ? setEditing : undefined} />)}</ul>
      )}
      {editing && <TaskForm task={editing} team={team} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
