'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, api, leadsOthers, useSession, useToast } from '../../components/ui';
import { OutcomeForm, VisitForm, VisitRow, loadProjects } from './visit-ui';
import FieldToday from './field-today';
import { setupOf } from '@/lib/industries';

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Site visits as a month calendar: dots for each day's visits, the chosen day's visits below,
// and the visits that still need an outcome at the top.
export default function Visits() {
  const user = useSession();
  const toast = useToast();
  const lead = leadsOthers(user);
  const { terms, label: business } = setupOf(user);
  const homes = Boolean(terms.places);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [mine, setMine] = useState(!lead);
  const [project, setProject] = useState('');
  const [projects, setProjects] = useState([]);
  const [visits, setVisits] = useState(null);
  const [pending, setPending] = useState([]);
  const [team, setTeam] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [tick, setTick] = useState(0); // refreshes "In the field today" after changes
  // The calendar uses the browser's dates and language, so it's drawn only in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const load = useCallback(() => {
    const from = new Date(month.getFullYear(), month.getMonth(), 1), to = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const q = `&mine=${mine ? 1 : 0}${project ? `&projectId=${project}` : ''}`;
    api(`/api/visits?from=${from.toISOString()}&to=${to.toISOString()}${q}`).then(d => setVisits(d.visits)).catch(e => { toast(e.message, true); setVisits([]); });
    api(`/api/visits?from=${new Date(Date.now() - 30 * 864e5).toISOString()}&to=${new Date().toISOString()}${q}`).then(d => setPending(d.visits.filter(v => v.status === 'scheduled'))).catch(() => {});
  }, [month, mine, project, toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (homes) loadProjects().then(setProjects).catch(() => {}); if (lead) api('/api/team').then(d => setTeam(d.team.filter(m => m.active !== false))).catch(() => {}); }, [lead]);

  const byDay = useMemo(() => { const m = {}; for (const v of visits ?? []) (m[dayKey(new Date(v.scheduledAt))] ??= []).push(v); return m; }, [visits]);
  const cells = useMemo(() => {
    const start = (month.getDay() + 6) % 7, days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(start).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);
  const today = dayKey(new Date());
  const list = byDay[day] ?? [];
  const shift = n => { const m = new Date(month.getFullYear(), month.getMonth() + n, 1); setMonth(m); setDay(dayKey(m.getMonth() === new Date().getMonth() && m.getFullYear() === new Date().getFullYear() ? new Date() : m)); };
  const done = () => { setDialog(null); load(); setTick(t => t + 1); };

  if (!mounted) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">{homes ? 'Real estate' : business}</div><h1>{terms.Meetings}</h1><p>{homes ? 'Who is coming, when and to which project. The buyer gets a reminder before, and so does whoever shows the site.'
          : `Every ${terms.meeting} in one calendar. The ${terms.person} can get a confirmation and a reminder, and so does whoever takes it.`}</p></div>
        <div className="row-gap">
          {user.access.active && <button className="btn btn-primary" onClick={() => setDialog({ type: 'new' })}><Icon name="plus" />Book {homes ? 'a visit' : `a ${terms.meeting}`}</button>}
        </div>
      </div>
      <div className="card card-pad inv-bar">
        <div className="row-gap">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="arrow" className="flip" /></button>
          <strong className="cal-month">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><Icon name="arrow" /></button>
        </div>
        <div className="row-gap">
          {projects.length > 1 && <select className="select" value={project} onChange={e => setProject(e.target.value)} aria-label="Project"><option value="">All projects</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          {lead && <div className="segmented small" role="tablist" aria-label="Whose calendar">{[[false, 'Team'], [true, 'Mine']].map(([v, l]) => <button key={l} role="tab" aria-selected={mine === v} className={mine === v ? 'on' : ''} onClick={() => setMine(v)}>{l}</button>)}</div>}
        </div>
      </div>

      {lead && user.field.on && <FieldToday refresh={tick} />}

      {pending.length > 0 && (
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="alert" /></div><div className="grow"><h2>Outcome needed ({pending.length})</h2><span className="hint">{homes ? 'These visits have passed.' : `These ${terms.meetings} have passed.`} Did they come, and how did it go?</span></div></div>
          <ul className="visit-list">{pending.map(v => <VisitRow key={v.id} visit={v} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} />)}</ul>
        </div>
      )}

      <div className="visits-layout">
        <div className="card cal-card">
          <div className="cal-grid" role="grid" aria-label="Calendar">
            {WEEK.map(w => <span key={w} className="cal-week">{w}</span>)}
            {cells.map((d, i) => {
              if (!d) return <span key={'x' + i} />;
              const k = dayKey(d), items = byDay[k] ?? [];
              return (
                <button key={k} className={'cal-day' + (k === day ? ' on' : '') + (k === today ? ' today' : '')} onClick={() => setDay(k)} aria-label={`${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, ${items.length} ${items.length === 1 ? terms.meeting : terms.meetings}`}>
                  <span>{d.getDate()}</span>
                  {items.length > 0 && <b className="cal-count">{items.length}</b>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div className="grow"><h2>{new Date(day + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            <span className="hint">{list.length ? `${list.length} ${list.length === 1 ? terms.meeting : terms.meetings}` : `No ${terms.meetings}`}</span></div></div>
          {visits === null ? <div className="card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>
            : list.length === 0 ? <Empty icon="calendar" title="Nothing booked">Book from here or from a lead’s screen.</Empty>
              : <ul className="visit-list">{list.map(v => <VisitRow key={v.id} visit={v} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} onEdit={x => setDialog({ type: 'edit', visit: x })} />)}</ul>}
        </div>
      </div>

      {dialog?.type === 'new' && <VisitForm visit={{ scheduledAt: day > today ? new Date(day + 'T11:00').toISOString() : undefined, projectId: project || undefined }} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'edit' && <VisitForm visit={dialog.visit} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'outcome' && <OutcomeForm visit={dialog.visit} onClose={() => setDialog(null)} onSaved={done} />}
    </>
  );
}
