'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, relativeTime, useSession, useToast } from '../../components/ui';
import EmiCalculator from '../../components/emi';
import { LeadPicker } from '../deal-editor';
import { money } from '@/lib/deals';
import { setupOf } from '@/lib/industries';
import { FACINGS, HOLD_HOURS, UNIT_KINDS, UNIT_STATUS, unitName } from '@/lib/realty-kinds';
import { pinText } from '@/lib/field-kinds';
import { getPosition } from '../visits/visit-ui';

const STATUS_ORDER = ['available', 'hold', 'booked', 'sold', 'blocked'];

export function RealEstateOnly({ children }) {
  const user = useSession();
  if (setupOf(user).industry === 'real_estate') return children;
  return <div className="card"><Empty icon="building" title="For real estate businesses">This page is part of the real estate tools. {isAdmin(user) ? <>Switch your industry to Real estate in <Link href="/settings">Settings</Link> to use it.</> : 'Ask your admin if you need it.'}</Empty></div>;
}

export function StatusCounts({ counts, total = true }) {
  return (
    <span className="unit-counts">
      {STATUS_ORDER.filter(s => counts?.[s]).map(s => <span key={s}><i style={{ background: UNIT_STATUS[s].color }} />{counts[s]} {UNIT_STATUS[s].label.toLowerCase()}</span>)}
      {total && !Object.values(counts ?? {}).some(Boolean) && <span className="hint">No units yet</span>}
    </span>
  );
}

export default function Inventory() {
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const router = useRouter();
  const params = useSearchParams();
  const [projects, setProjects] = useState(null);
  const [data, setData] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [filter, setFilter] = useState('all');
  const [kind, setKind] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [forLead, setForLead] = useState(null);
  const projectId = params.get('project') ?? projects?.[0]?.id ?? null;
  const leadId = params.get('lead');

  const loadProjects = useCallback(() => api('/api/projects').then(d => setProjects(d.projects)).catch(e => { toast(e.message, true); setProjects([]); }), [toast]);
  const loadProject = useCallback(() => { if (projectId) api(`/api/projects/${projectId}`).then(setData).catch(e => toast(e.message, true)); }, [projectId, toast]);
  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { setData(null); setPicked(new Set()); loadProject(); }, [loadProject]);
  useEffect(() => { if (leadId) api(`/api/leads/${leadId}`).then(d => setForLead(d.lead)).catch(() => setForLead(null)); else setForLead(null); }, [leadId]);
  const reload = () => { loadProject(); loadProjects(); };
  const pick = id => router.replace(`/inventory?project=${id}${leadId ? `&lead=${leadId}` : ''}`, { scroll: false });

  const kinds = useMemo(() => [...new Set((data?.units ?? []).map(u => u.kind).filter(Boolean))], [data]);
  const shown = u => (filter === 'all' || u.status === filter) && (!kind || u.kind === kind);
  const counts = useMemo(() => (data?.units ?? []).reduce((a, u) => ({ ...a, [u.status]: (a[u.status] ?? 0) + 1 }), {}), [data]);

  function tap(u) {
    if (selecting) { setPicked(s => { const n = new Set(s); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n; }); return; }
    setDialog({ type: 'unit', unit: u });
  }

  if (projects === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  const project = projects.find(p => p.id === projectId);
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">Real estate</div><h1>Inventory</h1><p>Every unit in every project, coloured by status. Tap a unit to hold it for a buyer, book it or work out the EMI.</p></div>
        {admin && <div className="row-gap"><button className="btn" onClick={() => setDialog({ type: 'project' })}><Icon name="plus" />Project</button>
          {project && <button className="btn btn-primary" onClick={() => setDialog({ type: 'tower' })}><Icon name="plus" />Tower or block</button>}</div>}
      </div>

      {forLead && <div className="notice info"><Icon name="users" /><div className="grow">Choosing a unit for <b>{forLead.name}</b>. Tap an available unit to hold or book it for them.</div>
        <button className="btn btn-sm" onClick={() => router.replace(`/inventory${projectId ? `?project=${projectId}` : ''}`)}>Done</button></div>}

      {projects.length === 0 ? (
        <div className="card"><Empty icon="building" title="No projects yet" action={admin && <button className="btn btn-primary" onClick={() => setDialog({ type: 'project' })}><Icon name="plus" />Add your first project</button>}>
          {admin ? 'Add a project, then its towers. TAG CRM makes every unit for you (floors × units per floor), and you can change prices and details later.' : 'Your admin hasn’t added any projects yet.'}</Empty></div>
      ) : (
        <div className="stack">
          <div className="project-tabs" role="tablist" aria-label="Project">
            {projects.map(p => (
              <button key={p.id} role="tab" aria-selected={p.id === projectId} className={'project-tab' + (p.id === projectId ? ' on' : '')} onClick={() => pick(p.id)}>
                <strong>{p.name}</strong><small>{[p.location, p.fromPrice && `from ${money(p.fromPrice, true)}`].filter(Boolean).join(' · ') || `${p.towers} tower${p.towers === 1 ? '' : 's'}`}</small>
                <StatusCounts counts={p.counts} />
              </button>
            ))}
          </div>

          {!data ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div> : (
            <>
              <div className="card card-pad inv-bar">
                <div className="chips-row">
                  <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>All {data.units.length}</button>
                  {STATUS_ORDER.filter(s => counts[s]).map(s => <button key={s} className={'chip' + (filter === s ? ' on' : '')} style={{ '--c': UNIT_STATUS[s].color }} onClick={() => setFilter(s)}><i className="dot" style={{ background: UNIT_STATUS[s].color }} />{UNIT_STATUS[s].label} {counts[s]}</button>)}
                </div>
                <div className="row-gap">
                  {kinds.length > 1 && <select className="select" value={kind} onChange={e => setKind(e.target.value)} aria-label="Unit type"><option value="">All types</option>{kinds.map(k => <option key={k}>{k}</option>)}</select>}
                  {admin && data.units.length > 0 && <button className={'btn btn-sm' + (selecting ? ' btn-dark' : '')} onClick={() => { setSelecting(s => !s); setPicked(new Set()); }}>{selecting ? 'Stop selecting' : 'Select units'}</button>}
                  {admin && <button className="icon-btn" onClick={() => setDialog({ type: 'project', project: data.project })} aria-label="Edit project"><Icon name="edit" /></button>}
                </div>
              </div>
              {selecting && (
                <div className="notice"><Icon name="check" /><div className="grow">{picked.size ? <><b>{picked.size}</b> unit{picked.size === 1 ? '' : 's'} selected.</> : 'Tap units to select them, then change them all at once (price, type, area, status).'}</div>
                  {picked.size > 0 && <><button className="btn btn-sm" onClick={() => setPicked(new Set())}>Clear</button><button className="btn btn-sm btn-primary" onClick={() => setDialog({ type: 'bulk' })}>Change {picked.size}</button></>}</div>
              )}
              {data.towers.length === 0 ? <div className="card"><Empty icon="building" title="No towers yet" action={admin && <button className="btn btn-primary" onClick={() => setDialog({ type: 'tower' })}><Icon name="plus" />Add a tower or block</button>}>A tower, block, wing or phase holds the units.</Empty></div>
                : data.towers.map(t => <TowerGrid key={t.id} tower={t} units={data.units.filter(u => u.towerId === t.id)} shown={shown} picked={picked} selecting={selecting} onTap={tap}
                  admin={admin} onChanged={reload} onSelectFloor={ids => setPicked(s => { const n = new Set(s); const all = ids.every(i => n.has(i)); ids.forEach(i => (all ? n.delete(i) : n.add(i))); return n; })} />)}
            </>
          )}
        </div>
      )}

      {dialog?.type === 'project' && <ProjectForm project={dialog.project} onClose={() => setDialog(null)} onSaved={id => { setDialog(null); loadProjects().then(() => { if (id) pick(id); else reload(); }); }} />}
      {dialog?.type === 'tower' && project && <TowerForm project={project} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); reload(); }} />}
      {dialog?.type === 'bulk' && <BulkForm ids={[...picked]} units={data.units.filter(u => picked.has(u.id))} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); setPicked(new Set()); setSelecting(false); reload(); }} />}
      {dialog?.type === 'unit' && <UnitDialog unit={dialog.unit} project={data?.project} forLead={forLead} onClose={() => setDialog(null)} onChanged={() => { reload(); }} />}
    </>
  );
}

function TowerGrid({ tower, units, shown, picked, selecting, onTap, admin, onChanged, onSelectFloor }) {
  const toast = useToast();
  const floors = useMemo(() => { const m = new Map(); for (const u of units) { if (!m.has(u.floor)) m.set(u.floor, []); m.get(u.floor).push(u); } return [...m.entries()].sort((a, b) => b[0] - a[0]); }, [units]);
  const counts = units.reduce((a, u) => ({ ...a, [u.status]: (a[u.status] ?? 0) + 1 }), {});
  async function rename() {
    const name = window.prompt('New name for this tower', tower.name);
    if (!name || name === tower.name) return;
    try { await api(`/api/towers/${tower.id}`, { method: 'PATCH', body: { name } }); onChanged(); } catch (e) { toast(e.message, true); }
  }
  async function remove() {
    if (!window.confirm(`Delete ${tower.name} and its ${units.length} units? This can’t be undone.`)) return;
    try { await api(`/api/towers/${tower.id}`, { method: 'DELETE' }); toast('Tower deleted'); onChanged(); } catch (e) { toast(e.message, true); }
  }
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="building" /></div>
        <div className="grow"><h2>{tower.name}</h2><StatusCounts counts={counts} /></div>
        {admin && <div className="row-gap"><button className="icon-btn" onClick={rename} aria-label={`Rename ${tower.name}`}><Icon name="edit" /></button><button className="icon-btn" onClick={remove} aria-label={`Delete ${tower.name}`}><Icon name="trash" /></button></div>}
      </div>
      <div className="unit-grid-wrap">
        <div className="unit-grid">
          {floors.map(([floor, list]) => (
            <div className="unit-floor" key={floor}>
              <button className="floor-label" disabled={!selecting} onClick={() => onSelectFloor(list.map(u => u.id))} title={selecting ? 'Select this whole floor' : undefined}>{floor === 0 ? 'G' : floor}</button>
              {list.map(u => {
                const on = shown(u);
                return (
                  <button key={u.id} className={'unit-cell ' + u.status + (picked.has(u.id) ? ' picked' : '') + (on ? '' : ' faded')} onClick={() => onTap(u)}
                    style={{ '--c': UNIT_STATUS[u.status].color }} aria-label={`${unitName(u)}, ${u.kind || 'unit'}, ${UNIT_STATUS[u.status].label}${u.price ? ', ' + money(u.price, true) : ''}`}>
                    <b>{u.number}</b><small>{u.kind || '–'}</small>{u.price ? <small className="u-price">{money(u.price, true)}</small> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProjectForm({ project, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: project?.name ?? '', location: project?.location ?? '', rera: project?.rera ?? '', notes: project?.notes ?? '', place: pinText(project?.lat, project?.lng) });
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  // Standing at the site: take this phone's position as the project's map pin.
  async function here() {
    setFinding(true);
    try { const p = await getPosition(); set('place', `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`); toast(`Location set (accurate to about ${Math.round(p.accuracy)} m)`); }
    catch (err) { toast(err.message, true); }
    setFinding(false);
  }
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = project ? await api(`/api/projects/${project.id}`, { method: 'PATCH', body: form }) : await api('/api/projects', { method: 'POST', body: form });
      toast(project ? 'Project saved' : 'Project added'); onSaved(r.id);
    } catch (err) { toast(err.message, true); setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(`Delete ${project.name} with all its towers and units? This can’t be undone.`)) return;
    try { await api(`/api/projects/${project.id}`, { method: 'DELETE' }); toast('Project deleted'); window.location.assign('/inventory'); } catch (err) { toast(err.message, true); }
  }
  return (
    <Modal title={project ? `Edit ${project.name}` : 'Add a project'} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="pj-name">Project name</label><input id="pj-name" className="input" value={form.name} maxLength={120} onChange={e => set('name', e.target.value)} placeholder="e.g. Green Valley Residency" autoFocus required /></div>
          <div className="full field"><label className="label" htmlFor="pj-loc">Location</label><input id="pj-loc" className="input" value={form.location} maxLength={200} onChange={e => set('location', e.target.value)} placeholder="e.g. Sector 150, Noida" /></div>
          <div className="full field"><label className="label" htmlFor="pj-place">Map location</label>
            <input id="pj-place" className="input" value={form.place} maxLength={500} onChange={e => set('place', e.target.value)} placeholder="Paste a Google Maps link, or 28.6139, 77.2090" />
            <div><button type="button" className="btn btn-sm" style={{ marginTop: 8 }} disabled={finding} onClick={here}><Icon name="pin" />{finding ? 'Finding…' : 'I’m at the site: use my location'}</button></div>
            <small className="hint">Site visits to this project use it to check the salesperson’s GPS check-in.</small></div>
          <div className="full field"><label className="label" htmlFor="pj-rera">RERA number</label><input id="pj-rera" className="input" value={form.rera} maxLength={60} onChange={e => set('rera', e.target.value)} placeholder="Printed on the booking form" /></div>
          <div className="full field"><label className="label" htmlFor="pj-notes">Notes</label><textarea id="pj-notes" className="textarea" rows={2} value={form.notes} maxLength={2000} onChange={e => set('notes', e.target.value)} /></div>
        </div>
        <div className="row">
          {project && <button type="button" className="btn btn-ghost danger-text" onClick={remove}>Delete</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TowerForm({ project, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', floors: '12', perFloor: '4', startFloor: 1, numbering: 'floor', kind: '2 BHK', carpet: '', price: '', facing: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const floors = Number(form.floors) || 0, per = Number(form.perFloor) || 0, total = floors * per;
  const sample = form.numbering === 'serial' ? `1 to ${total}` : `${form.startFloor === 0 ? 'G01' : '101'}, ${form.startFloor === 0 ? 'G02' : '102'} … ${form.startFloor + floors - 1}${String(per).padStart(2, '0')}`;
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api(`/api/projects/${project.id}/towers`, { method: 'POST', body: { ...form, floors, perFloor: per } }); toast(`${form.name} added with ${r.units} units`); onSaved(); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  return (
    <Modal title={`Add a tower to ${project.name}`} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="tw-name">Name</label><input id="tw-name" className="input" value={form.name} maxLength={40} onChange={e => set('name', e.target.value)} placeholder="e.g. A, Tower 1, Block B, Phase 1" autoFocus required /></div>
          <div className="field"><label className="label" htmlFor="tw-floors">Floors</label><input id="tw-floors" className="input" inputMode="numeric" value={form.floors} onChange={e => set('floors', e.target.value)} required /></div>
          <div className="field"><label className="label" htmlFor="tw-per">Units on each floor</label><input id="tw-per" className="input" inputMode="numeric" value={form.perFloor} onChange={e => set('perFloor', e.target.value)} required /></div>
          <div className="full field"><span className="label">Numbering</span>
            <div className="chips-row">
              <button type="button" className={'chip' + (form.numbering === 'floor' && form.startFloor === 1 ? ' on' : '')} onClick={() => setForm(f => ({ ...f, numbering: 'floor', startFloor: 1 }))}>Flats from 1st floor (101, 102…)</button>
              <button type="button" className={'chip' + (form.numbering === 'floor' && form.startFloor === 0 ? ' on' : '')} onClick={() => setForm(f => ({ ...f, numbering: 'floor', startFloor: 0 }))}>From ground (G01…)</button>
              <button type="button" className={'chip' + (form.numbering === 'serial' ? ' on' : '')} onClick={() => setForm(f => ({ ...f, numbering: 'serial', startFloor: 0 }))}>Plots or villas (1, 2, 3…)</button>
            </div>
            <small className="hint">{total > 0 ? `Makes ${total} units: ${sample}.` : 'Enter floors and units.'}</small></div>
          <div className="field"><label className="label" htmlFor="tw-kind">Type (most units)</label><input id="tw-kind" className="input" list="unit-kinds" value={form.kind} maxLength={40} onChange={e => set('kind', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="tw-carpet">Carpet area (sq ft)</label><input id="tw-carpet" className="input" inputMode="decimal" value={form.carpet} onChange={e => set('carpet', e.target.value)} placeholder="Optional" /></div>
          <div className="field"><label className="label" htmlFor="tw-price">Price</label><input id="tw-price" className="input" inputMode="decimal" value={form.price} onChange={e => set('price', e.target.value)} placeholder="e.g. 85 lakh" /></div>
          <div className="field"><label className="label" htmlFor="tw-facing">Facing</label><select id="tw-facing" className="select" value={form.facing} onChange={e => set('facing', e.target.value)}><option value="">Not set</option>{FACINGS.map(f => <option key={f}>{f}</option>)}</select></div>
        </div>
        <datalist id="unit-kinds">{UNIT_KINDS.map(k => <option key={k} value={k} />)}</datalist>
        <p className="hint">You can change any unit afterwards, or select a floor and change it in one go.</p>
        <div className="row"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy || total < 1}>{busy ? 'Adding…' : `Add ${total || ''} units`}</button></div>
      </form>
    </Modal>
  );
}

// Change one unit or many: only the boxes you fill in are changed.
function BulkForm({ ids, units, onClose, onSaved }) {
  const toast = useToast();
  const one = units.length === 1 ? units[0] : null;
  const [form, setForm] = useState({ price: one?.price ? String(one.price) : '', kind: one?.kind ?? '', carpet: one?.carpet ? String(one.carpet) : '', facing: one?.facing ?? '', note: one?.note ?? '', status: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const body = { ids };
    for (const k of ['price', 'kind', 'carpet', 'facing', 'note', 'status']) if (form[k] !== '' || (one && k !== 'status' && String(one[k] ?? '') !== form[k])) body[k] = form[k];
    try { const r = await api('/api/units', { method: 'PATCH', body }); toast(`${r.changed} unit${r.changed === 1 ? '' : 's'} changed${r.skipped ? ` · ${r.skipped} kept their status (booked or on hold)` : ''}`); onSaved(); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(`Delete ${ids.length} unit${ids.length === 1 ? '' : 's'}? Booked units are kept.`)) return;
    try { const r = await api('/api/units', { method: 'DELETE', body: { ids } }); toast(`${r.deleted} deleted${r.kept ? ` · ${r.kept} booked kept` : ''}`); onSaved(); } catch (err) { toast(err.message, true); }
  }
  return (
    <Modal title={one ? `Edit ${unitName(one)}` : `Change ${ids.length} units`} onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        {!one && <p className="hint">Leave a box empty to keep what each unit has.</p>}
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="bu-price">Price</label><input id="bu-price" className="input" inputMode="decimal" value={form.price} onChange={e => set('price', e.target.value)} placeholder="e.g. 92 lakh" /></div>
          <div className="field"><label className="label" htmlFor="bu-kind">Type</label><input id="bu-kind" className="input" list="unit-kinds-b" value={form.kind} maxLength={40} onChange={e => set('kind', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="bu-carpet">Carpet area (sq ft)</label><input id="bu-carpet" className="input" inputMode="decimal" value={form.carpet} onChange={e => set('carpet', e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="bu-facing">Facing</label><select id="bu-facing" className="select" value={form.facing} onChange={e => set('facing', e.target.value)}><option value="">{one ? 'Not set' : 'Keep'}</option>{FACINGS.map(f => <option key={f}>{f}</option>)}</select></div>
          <div className="full field"><label className="label" htmlFor="bu-status">Status</label>
            <select id="bu-status" className="select" value={form.status} onChange={e => set('status', e.target.value)}>
              <option value="">Keep</option><option value="available">Available</option><option value="blocked">Not for sale</option><option value="sold">Sold (registered; only booked units)</option>
            </select></div>
          {one && <div className="full field"><label className="label" htmlFor="bu-note">Note</label><input id="bu-note" className="input" value={form.note} maxLength={300} onChange={e => set('note', e.target.value)} placeholder="e.g. Corner unit, park view" /></div>}
        </div>
        <datalist id="unit-kinds-b">{UNIT_KINDS.map(k => <option key={k} value={k} />)}</datalist>
        <div className="row"><button type="button" className="btn btn-ghost danger-text" onClick={remove}>Delete</button><span className="grow" />
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

function UnitDialog({ unit: first, project, forLead, onClose, onChanged }) {
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const [unit, setUnit] = useState(first);
  const [mode, setMode] = useState(null);
  const [lead, setLead] = useState(forLead ?? null);
  const [hours, setHours] = useState(48);
  const [busy, setBusy] = useState(false);
  const canWork = user.access.active;
  async function hold() {
    if (!lead) return toast('Choose the lead to hold it for.', true);
    setBusy(true);
    try { const r = await api(`/api/units/${unit.id}/hold`, { method: 'POST', body: { leadId: lead.id, hours } }); setUnit(r.unit); setMode(null); toast(`Held for ${lead.name}`); onChanged(); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function release() {
    setBusy(true);
    try { const r = await api(`/api/units/${unit.id}/hold`, { method: 'DELETE' }); setUnit(r.unit); toast('Hold released'); onChanged(); } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  const s = UNIT_STATUS[unit.status];
  const bookFor = unit.status === 'hold' ? unit.holdLeadId : lead?.id;
  if (mode === 'emi') return <Modal wide title={`EMI for ${unitName(unit)}`} onClose={() => setMode(null)}><EmiCalculator price={unit.price} leadName={lead?.name} leadPhone={lead?.phone} compact /><div className="row"><button className="btn" onClick={() => setMode(null)}>Back</button></div></Modal>;
  if (mode === 'edit') return <BulkForm ids={[unit.id]} units={[unit]} onClose={() => setMode(null)} onSaved={() => { onChanged(); onClose(); }} />;
  return (
    <Modal title={`${project?.name ?? ''} · ${unitName(unit)}`} onClose={busy ? undefined : onClose}>
      <div className="unit-detail">
        <span className="pill tone" style={{ '--c': s.color }}>{s.label}</span>
        <dl className="kv">
          <div><dt>Type</dt><dd>{unit.kind || '–'}</dd></div>
          <div><dt>Floor</dt><dd>{unit.floor === 0 ? 'Ground' : unit.floor}</dd></div>
          <div><dt>Carpet area</dt><dd>{unit.carpet ? `${unit.carpet.toLocaleString('en-IN')} sq ft` : '–'}</dd></div>
          <div><dt>Facing</dt><dd>{unit.facing || '–'}</dd></div>
          <div><dt>Price</dt><dd>{unit.price ? money(unit.price) : 'Not set'}{unit.price && unit.carpet ? <small> · ₹{Math.round(unit.price / unit.carpet).toLocaleString('en-IN')}/sq ft</small> : null}</dd></div>
          {unit.note && <div><dt>Note</dt><dd>{unit.note}</dd></div>}
        </dl>
        {unit.status === 'hold' && <p className="notice"><Icon name="clock" /><span className="grow">On hold for <Link href={`/?lead=${unit.holdLeadId}`}>{unit.holdLeadName}</Link> by {unit.holdByName ?? 'someone'}, until {new Date(unit.holdUntil).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} ({relativeTime(unit.holdUntil)}).</span></p>}
        {(unit.status === 'booked' || unit.status === 'sold') && unit.bookingId && <p className="notice info"><Icon name="file" /><span className="grow">Booked by <b>{unit.buyerName}</b> · {unit.bookingNumber}.</span>
          <a className="btn btn-sm" href={`/print/booking/${unit.bookingId}`} target="_blank" rel="noopener noreferrer">Booking form</a>{unit.dealId && <Link className="btn btn-sm" href={`/deals/${unit.dealId}`}>Deal</Link>}</p>}
      </div>
      {mode === 'hold' && (
        <div className="hold-box">
          <span className="label">Hold for</span>
          <LeadPicker lead={lead} onPick={setLead} />
          <div className="chips-row" style={{ marginTop: 10 }}>{HOLD_HOURS.map(([h, l]) => <button key={h} type="button" className={'chip t-orange' + (hours === h ? ' on' : '')} onClick={() => setHours(h)}>{l}</button>)}</div>
          <p className="hint">Nobody else can hold or book it until then. It frees itself when the time is up, and you’ll get a reminder.</p>
          <div className="row"><button className="btn" onClick={() => setMode(null)}>Back</button><button className="btn btn-primary" disabled={busy || !lead} onClick={hold}>{busy ? 'Holding…' : 'Hold unit'}</button></div>
        </div>
      )}
      {!mode && (
        <div className="row unit-actions">
          {admin && <button className="btn btn-ghost" onClick={() => setMode('edit')}><Icon name="edit" />Edit</button>}
          <span className="grow" />
          <button className="btn" onClick={() => setMode('emi')}><Icon name="card" />EMI</button>
          {canWork && unit.status === 'hold' && (unit.holdBy === user.id || admin || user.role === 'manager') && <button className="btn" disabled={busy} onClick={release}>Release hold</button>}
          {canWork && unit.status === 'available' && <button className="btn" onClick={() => setMode('hold')}><Icon name="clock" />Hold</button>}
          {canWork && (unit.status === 'available' || unit.status === 'hold') && <Link className="btn btn-primary" href={`/inventory/book?unit=${unit.id}${bookFor ? `&lead=${bookFor}` : ''}`}>Book</Link>}
        </div>
      )}
    </Modal>
  );
}
