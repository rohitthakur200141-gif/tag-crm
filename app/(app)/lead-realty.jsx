'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { Modal, api, relativeTime, useToast } from '../components/ui';
import EmiCalculator from '../components/emi';
import { OutcomeForm, VisitForm, VisitRow, loadProjects } from './visits/visit-ui';
import { money } from '@/lib/deals';

// Real estate on the lead screen: project and channel partner, site visits, units held for the lead, bookings, EMI.
export default function LeadRealty({ lead, canWork, team }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [visits, setVisits] = useState(null);
  const [projects, setProjects] = useState([]);
  const [partners, setPartners] = useState([]);
  const [dialog, setDialog] = useState(null);
  const load = useCallback(() => {
    api(`/api/leads/${lead.id}/realty`).then(setInfo).catch(() => setInfo({}));
    api(`/api/visits?leadId=${lead.id}`).then(d => setVisits(d.visits)).catch(() => setVisits([]));
  }, [lead.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadProjects().then(setProjects).catch(() => {}); api('/api/partners').then(d => setPartners(d.partners.filter(p => p.active !== false))).catch(() => {}); }, []);

  async function change(key, value) {
    try { await api(`/api/leads/${lead.id}/realty`, { method: 'PATCH', body: { [key]: value || null } }); load(); toast('Saved'); window.dispatchEvent(new Event('tag:changed')); }
    catch (e) { toast(e.message, true); }
  }
  const done = () => { setDialog(null); load(); window.dispatchEvent(new Event('tag:changed')); };
  if (!info) return null;
  const upcoming = (visits ?? []).filter(v => v.status === 'scheduled');
  const past = (visits ?? []).filter(v => v.status !== 'scheduled').slice(0, 3);
  return (
    <div className="section realty-section">
      <div className="section-title"><Icon name="building" size={14} />Property</div>
      <div className="realty-pickers">
        <label className="field"><span className="label">Interested in</span>
          <select className="select" value={info.projectId ?? ''} disabled={!canWork} onChange={e => change('projectId', e.target.value)}>
            <option value="">No project yet</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
        <label className="field"><span className="label">Channel partner</span>
          <select className="select" value={info.partnerId ?? ''} disabled={!canWork} onChange={e => change('partnerId', e.target.value)}>
            <option value="">Direct (no partner)</option>{partners.map(p => <option key={p.id} value={p.id}>{p.name}{p.firm ? ` · ${p.firm}` : ''}</option>)}
            {info.partnerId && !partners.some(p => p.id === info.partnerId) && <option value={info.partnerId}>{info.partnerName}</option>}
          </select></label>
      </div>

      <ul className="visit-list compact">
        {upcoming.map(v => <VisitRow key={v.id} visit={v} showLead={false} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} onEdit={x => setDialog({ type: 'edit', visit: x })} />)}
        {past.map(v => <VisitRow key={v.id} visit={v} showLead={false} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} />)}
      </ul>

      {info.holds?.length > 0 && <ul className="realty-list">{info.holds.map(h => (
        <li key={h.id}><Icon name="clock" size={14} /><span className="grow"><b>{h.projectName} {h.towerName}-{h.number}</b> on hold {h.kind && `· ${h.kind}`} {h.price ? `· ${money(h.price, true)}` : ''}<small> · ends {relativeTime(h.holdUntil)}</small></span>
          {canWork && <Link className="btn btn-sm btn-primary" href={`/inventory/book?unit=${h.id}&lead=${lead.id}`}>Book</Link>}</li>))}</ul>}
      {info.bookings?.length > 0 && <ul className="realty-list">{info.bookings.map(b => (
        <li key={b.id}><Icon name="check" size={14} /><span className="grow"><b>Booked {b.unit.project} {b.unit.name}</b><small> · {b.number} · {money(b.total, true)}{b.status === 'cancelled' ? ' · cancelled' : ''}</small></span>
          <a className="btn btn-sm" href={`/print/booking/${b.id}`} target="_blank" rel="noopener noreferrer">Form</a><Link className="btn btn-sm" href={`/deals/${b.dealId}`}>Deal</Link></li>))}</ul>}

      <div className="row-gap realty-actions">
        {canWork && <button className="btn btn-sm" onClick={() => setDialog({ type: 'new' })}><Icon name="calendar" />Book site visit</button>}
        <Link className="btn btn-sm" href={`/inventory?lead=${lead.id}${info.projectId ? `&project=${info.projectId}` : ''}`}><Icon name="building" />Units</Link>
        <button className="btn btn-sm" onClick={() => setDialog({ type: 'emi' })}><Icon name="card" />EMI</button>
      </div>

      {dialog?.type === 'new' && <VisitForm visit={{ lead, projectId: info.projectId ?? undefined }} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'edit' && <VisitForm visit={dialog.visit} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'outcome' && <OutcomeForm visit={dialog.visit} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'emi' && <Modal wide title={`EMI for ${lead.name}`} onClose={() => setDialog(null)}><EmiCalculator leadName={lead.name} leadPhone={lead.phone} compact /><div className="row"><button className="btn" onClick={() => setDialog(null)}>Close</button></div></Modal>}
    </div>
  );
}
