'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Modal, api, leadsOthers, useSession, useToast } from '../../components/ui';
import { LeadPicker } from '../deal-editor';
import ClashNotice from '../clash';
import { VISIT_STATUS, outcomesFor } from '@/lib/realty-kinds';
import { setupOf } from '@/lib/industries';
import { EARLY_HOURS, LATE_HOURS, distanceText, mapLink, parsePin, pinText } from '@/lib/field-kinds';

// The phone's position, asked for only when someone taps a check-in button.
export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser can’t share your location.'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => reject(new Error(e.code === 1 ? 'Location is blocked for TAG CRM. Allow it in your browser or phone settings (Site settings → Location), then try again.'
        : e.code === 3 ? 'Finding your location took too long. Turn on Location (GPS) and try again.' : 'We couldn’t find your location. Turn on Location (GPS) and try again.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

const toInput = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const nextSat = () => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); d.setHours(11, 0, 0, 0); return d; };
const QUICK = [['Tomorrow 11 AM', () => at(1, 11)], ['Tomorrow 4 PM', () => at(1, 16)], ['Saturday 11 AM', nextSat], ['Sunday 11 AM', () => { const d = nextSat(); d.setDate(d.getDate() + 1); return d; }]];
export const visitWhen = iso => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const visitHour = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

let projectCache = null;
export const loadProjects = () => (projectCache ??= api('/api/projects').then(d => d.projects).catch(e => { projectCache = null; throw e; }));
export const forgetProjects = () => { projectCache = null; };

// Book or change a site visit (a demo, appointment, test drive… in other businesses: setupOf(user).terms.meeting). `visit` is an existing one, or a draft { lead } / { projectId }.
export function VisitForm({ visit, team = [], onClose, onSaved }) {
  const user = useSession();
  const toast = useToast();
  const editing = Boolean(visit?.id);
  const { terms } = setupOf(user);
  const homes = Boolean(terms.places); // real estate: project and pickup
  const [projects, setProjects] = useState([]);
  const [lead, setLead] = useState(visit?.lead ?? null);
  const [form, setForm] = useState({
    when: toInput(visit?.scheduledAt ? new Date(visit.scheduledAt) : at(1, 11)), projectId: visit?.projectId ?? '', userId: visit?.userId ?? user.id,
    pickup: visit?.pickup ?? false, pickupAddress: visit?.pickupAddress ?? '', notes: visit?.notes ?? '', place: pinText(visit?.placeLat, visit?.placeLng),
  });
  const [confirm, setConfirm] = useState(!editing);
  const [busy, setBusy] = useState(false);
  const [clash, setClash] = useState(null);
  const set = (k, v) => { setClash(null); setForm(f => ({ ...f, [k]: v })); };
  useEffect(() => { if (homes) loadProjects().then(p => { setProjects(p); if (!form.projectId && p.length === 1) set('projectId', p[0].id); }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e, { when = form.when, anyway = false } = {}) {
    e?.preventDefault();
    setClash(null);
    if (!editing && !lead) return toast('Choose the lead.', true);
    setBusy(true);
    const pin = parsePin(form.place);
    if (pin?.error) { setBusy(false); return toast(pin.error, true); }
    const body = { scheduledAt: new Date(when).toISOString(), ...(anyway ? { allowClash: true } : {}), projectId: form.projectId || null, pickup: form.pickup, pickupAddress: form.pickupAddress, notes: form.notes,
      ...(user.field.on ? { place: form.place } : {}),
      ...(leadsOthers(user) ? { userId: form.userId } : {}), ...(editing ? {} : { leadId: lead.id }) };
    // Open the WhatsApp window now, inside the click, so the browser doesn't block it.
    const win = confirm ? window.open('', '_blank') : null;
    try {
      const r = editing ? await api(`/api/visits/${visit.id}`, { method: 'PATCH', body }) : await api('/api/visits', { method: 'POST', body });
      toast(editing ? 'Saved' : r.leadMoved ? `${terms.Meeting} booked · lead moved to “${r.leadMoved}”` : `${terms.Meeting} booked`);
      if (confirm) {
        try { const n = await api(`/api/visits/${r.visit.id}/notify`, { method: 'POST', body: { kind: 'confirm', channel: 'whatsapp' } }); if (n.link) win.location = n.link; else { win?.close(); toast('Confirmation sent on WhatsApp'); } }
        catch (err) { win?.close(); toast(err.message, true); }
      }
      onSaved(r.visit);
    } catch (err) { win?.close(); if (err.data?.clash) setClash(err); else toast(err.message, true); setBusy(false); }
  }

  return (
    <Modal title={editing ? `${terms.Meeting} · ${visit.leadName}` : visit?.lead ? `${terms.Meeting} for ${visit.lead.name}` : `Book a ${terms.meeting}`} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          {!editing && !visit?.lead && <div className="full field"><span className="label">Lead</span><LeadPicker lead={lead} onPick={setLead} /></div>}
          <div className="full field"><label className="label" htmlFor="sv-when">When</label>
            <div className="chips-row" style={{ marginBottom: 8 }}>{QUICK.map(([l, f]) => <button key={l} type="button" className="chip t-orange" onClick={() => set('when', toInput(f()))}>{l}</button>)}</div>
            <input id="sv-when" className="input" type="datetime-local" value={form.when} onChange={e => set('when', e.target.value)} required />
            <ClashNotice error={clash} onUse={iso => { const when = toInput(new Date(iso)); set('when', when); save(null, { when }); }}
              onAnyway={clash?.data.clash.kind === 'visit' ? () => save(null, { anyway: true }) : undefined} anywayLabel="Take both together" /></div>
          {homes && <div className="full field"><label className="label" htmlFor="sv-project">Project</label>
            <select id="sv-project" className="select" value={form.projectId} onChange={e => set('projectId', e.target.value)}>
              <option value="">{projects.length ? 'Choose a project' : 'No projects yet (add them in Inventory)'}</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>}
          {leadsOthers(user) && team.length > 1 && <div className="full field"><label className="label" htmlFor="sv-who">{homes ? 'Who will show the site' : `Who will take the ${terms.meeting}`}</label>
            <select id="sv-who" className="select" value={form.userId} onChange={e => set('userId', e.target.value)}>{team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' (you)' : ''}</option>)}</select></div>}
          {homes && <div className="full field"><label className="check-row"><input type="checkbox" checked={form.pickup} onChange={e => set('pickup', e.target.checked)} /> We’ll pick them up</label>
            {form.pickup && <input className="input" value={form.pickupAddress} maxLength={300} onChange={e => set('pickupAddress', e.target.value)} placeholder="Pickup address" aria-label="Pickup address" style={{ marginTop: 8 }} required />}</div>}
          {user.field.on && <div className="full field"><label className="label" htmlFor="sv-place">Map location <span className="hint">(optional)</span></label>
            <input id="sv-place" className="input" value={form.place} maxLength={500} onChange={e => set('place', e.target.value)} placeholder="Paste a Google Maps link, or 28.6139, 77.2090" />
            <small className="hint">{homes ? 'Leave empty to use the project’s map location. ' : ''}Used to check that the GPS check-in happened here.</small></div>}
          <div className="full field"><label className="label" htmlFor="sv-notes">Notes</label><input id="sv-notes" className="input" value={form.notes} maxLength={1000} onChange={e => set('notes', e.target.value)} placeholder={homes ? 'e.g. Coming with parents, wants to see 3 BHK sample flat' : 'Anything to prepare or remember'} /></div>
          {!editing && <div className="full field"><label className="check-row"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} /> Send the {terms.person} a confirmation on WhatsApp</label></div>}
        </div>
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save' : `Book ${terms.meeting}`}</button></div>
      </form>
    </Modal>
  );
}

// After the visit: did they come, and how did it go?
export function OutcomeForm({ visit, onClose, onSaved }) {
  const toast = useToast();
  const { industry, terms } = setupOf(useSession());
  const [status, setStatus] = useState(visit.status === 'scheduled' ? 'done' : visit.status);
  const [outcome, setOutcome] = useState(visit.outcome ?? '');
  const [notes, setNotes] = useState(visit.notes ?? '');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api(`/api/visits/${visit.id}`, { method: 'PATCH', body: { status, outcome: status === 'done' ? outcome : null, notes } }); toast('Saved'); onSaved(r.visit); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={`How did ${visit.leadName}’s ${terms.meeting} go?`} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="chips-row">{['done', 'no_show', 'cancelled', 'scheduled'].map(s => <button key={s} type="button" className={`chip t-${{ done: 'green', scheduled: 'orange' }[s] ?? 'red'}${status === s ? ' on' : ''}`} onClick={() => setStatus(s)}>{s === 'scheduled' ? 'Still coming' : s === 'done' && !terms.places ? 'Done' : VISIT_STATUS[s]}</button>)}</div>
        {status === 'done' && <div className="field" style={{ marginTop: 14 }}><span className="label">Outcome</span>
          <div className="chips-row">{outcomesFor(industry).map(o => <button key={o} type="button" className={'chip' + (outcome === o ? ' on' : '')} onClick={() => setOutcome(o)}>{o}</button>)}</div></div>}
        <div className="field" style={{ marginTop: 14 }}><label className="label" htmlFor="vo-notes">Notes</label><textarea id="vo-notes" className="textarea" rows={3} value={notes} maxLength={1000} onChange={e => setNotes(e.target.value)} placeholder={terms.places ? 'Which units they liked, questions, who decides…' : 'What was discussed, questions, next step…'} /></div>
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

export function VisitStatus({ visit }) {
  const { terms } = setupOf(useSession());
  const past = visit.status === 'scheduled' && new Date(visit.scheduledAt) < new Date();
  const label = past ? 'Outcome needed' : visit.status === 'done' && visit.outcome ? visit.outcome : visit.status === 'done' && !terms.places ? 'Done' : VISIT_STATUS[visit.status];
  return <span className={'pill visit-status ' + (past ? 'late' : visit.status)}>{label}</span>;
}

// One visit in a list, with the buttons that matter now.
// The GPS check-in line under a visit: when they arrived, how far from the map pin, how long they stayed.
export function CheckInInfo({ visit }) {
  const { field } = useSession();
  if (!field.on || visit.status === 'cancelled') return null;
  if (!visit.arrivedAt) {
    const overdue = new Date(visit.scheduledAt).getTime() + 36e5 < Date.now();
    return overdue ? <span className="checkin-line none"><Icon name="pin" size={12} />No GPS check-in</span> : null;
  }
  const far = visit.arriveDistance != null && visit.arriveDistance > field.radius;
  const minutes = visit.leftAt ? Math.round((new Date(visit.leftAt) - new Date(visit.arrivedAt)) / 6e4) : null;
  return (
    <span className={'checkin-line' + (far ? ' far' : ' ok')}>
      <Icon name="pin" size={12} />
      Arrived {visitHour(visit.arrivedAt)}{visit.arriveDistance != null ? ` · ${far ? 'far: ' : ''}${distanceText(visit.arriveDistance)} from the pin` : ' · no map pin to compare'}
      {minutes != null ? ` · stayed ${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}` : visit.arrivedAt ? ' · still there' : ''}
      {' · '}<a href={mapLink(visit.arriveLat, visit.arriveLng)} target="_blank" rel="noopener noreferrer">map</a>
    </span>
  );
}

// "I've arrived" / "Leaving" for the person taking the visit, around its booked time.
function CheckInButtons({ visit, onChanged, onOutcome }) {
  const user = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const at = new Date(visit.scheduledAt).getTime(), now = Date.now();
  const mine = !visit.userId || visit.userId === user.id;
  if (!user.field.on || !mine || visit.status === 'cancelled' || (visit.arrivedAt && visit.leftAt)) return null;
  if (!visit.arrivedAt && (now < at - EARLY_HOURS * 36e5 || now > at + LATE_HOURS * 36e5)) return null;
  const step = visit.arrivedAt ? 'leave' : 'arrive';
  async function go() {
    setBusy(true);
    try {
      const pos = await getPosition();
      const r = await api(`/api/visits/${visit.id}/checkin`, { method: 'POST', body: { step, ...pos } });
      toast(step === 'arrive' ? (r.far ? `Checked in, but ${distanceText(r.distance)} from the map pin` : 'Checked in') : 'Checked out');
      onChanged?.();
      if (step === 'leave' && r.visit.status === 'scheduled') onOutcome?.(r.visit);
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  return <button className={'btn btn-sm' + (step === 'arrive' ? ' btn-primary' : '')} disabled={busy} onClick={go}><Icon name="pin" />{busy ? 'Finding you…' : step === 'arrive' ? 'I’ve arrived' : 'Leaving'}</button>;
}

export function VisitRow({ visit, showLead = true, onOutcome, onEdit, onChanged }) {
  const toast = useToast();
  const { terms } = setupOf(useSession());
  const upcoming = visit.status === 'scheduled';
  async function remind(channel) {
    const win = channel === 'whatsapp' ? window.open('', '_blank') : null;
    try { const r = await api(`/api/visits/${visit.id}/notify`, { method: 'POST', body: { kind: visit.confirmSentAt ? 'reminder' : 'confirm', channel } }); if (r.link) win.location = r.link; else { win?.close(); toast('Sent'); } onChanged?.(); }
    catch (e) { win?.close(); toast(e.message, true); }
  }
  return (
    <li className="visit-row">
      <span className="visit-time"><b>{visitHour(visit.scheduledAt)}</b><small>{new Date(visit.scheduledAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></span>
      <span className="grow">
        <strong>{showLead ? <Link href={`/?lead=${visit.leadId}`}>{visit.leadName}</Link> : visit.projectName ?? terms.Meeting}</strong>
        <small>{[showLead && visit.projectName, visit.userName && `with ${visit.userName}`, visit.pickup && `pickup: ${visit.pickupAddress}`, visit.confirmSentAt && 'confirmed', visit.notes].filter(Boolean).join(' · ')}</small>
        <CheckInInfo visit={visit} />
      </span>
      <VisitStatus visit={visit} />
      <span className="visit-actions">
        <CheckInButtons visit={visit} onChanged={onChanged} onOutcome={onOutcome} />
        {upcoming && new Date(visit.scheduledAt) > new Date() && <button className="btn btn-sm btn-wa" onClick={() => remind('whatsapp')} title={visit.confirmSentAt ? 'Send a reminder' : 'Send the confirmation'}><Icon name="whatsapp" />{visit.confirmSentAt ? 'Remind' : 'Confirm'}</button>}
        {onOutcome && <button className="btn btn-sm" onClick={() => onOutcome(visit)}>{upcoming ? 'Outcome' : 'Change'}</button>}
        {onEdit && upcoming && <button className="icon-btn small" onClick={() => onEdit(visit)} aria-label="Reschedule"><Icon name="edit" size={14} /></button>}
      </span>
    </li>
  );
}
