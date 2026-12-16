'use client';
import { useState } from 'react';
import Icon from '../components/icons';
import { Modal, api, isAdmin, useSession, useToast } from '../components/ui';
import { CONSENT_SOURCES, contactWarning } from '@/lib/security-rules';

const day = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// The red line at the top of a lead who is on DND or asked us to stop.
export function ContactBanner({ lead }) {
  const warning = contactWarning(lead);
  if (!warning) return null;
  return (
    <div className="notice danger contact-banner" role="note">
      <Icon name="alert" />
      <div className="grow"><b>{lead.consent === 'withdrawn' ? 'Asked not to be contacted' : 'On DND'}.</b> {warning}</div>
    </div>
  );
}

// "Are you sure?" before calling or messaging someone on DND or who asked us to stop.
export function ContactCheck({ lead, what, onGo, onClose }) {
  return (
    <Modal title={`${what} ${lead.name.split(' ')[0]}?`} onClose={onClose}>
      <div className="notice danger" style={{ marginBottom: 14 }}><Icon name="alert" /><div className="grow">{contactWarning(lead)}</div></div>
      <p className="hint" style={{ marginTop: 0 }}>Go ahead only if they asked you to get in touch, for example about a visit, a booking or a payment they made.</p>
      <div className="row">
        <button className="btn" onClick={onClose} autoFocus>Don’t contact</button>
        <button className="btn btn-danger" onClick={onGo}>They asked me to, continue</button>
      </div>
    </Modal>
  );
}

// Consent, DND, and a person's data requests, on the lead screen.
export default function LeadPrivacy({ lead, canWork, onChange }) {
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const [mode, setMode] = useState(null); // 'given' | 'erase'
  const [source, setSource] = useState(CONSENT_SOURCES[1]);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(null);
  const [typed, setTyped] = useState('');

  async function save(change, done) {
    setBusy(true);
    try { const r = await api(`/api/leads/${lead.id}/privacy`, { method: 'PATCH', body: change }); onChange?.(r.lead); toast(done); setMode(null); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function openErase() {
    setMode('erase'); setTyped(''); setKept(null);
    api(`/api/leads/${lead.id}/privacy?check=1`).then(d => setKept(d.kept)).catch(() => setKept({ deals: 0, bookings: 0 }));
  }
  async function erase() {
    setBusy(true);
    try {
      await api(`/api/leads/${lead.id}/privacy`, { method: 'DELETE', body: { confirm: 'ERASE' } });
      toast(`${lead.name}’s data was erased`);
      setMode(null);
      window.dispatchEvent(new Event('tag:changed'));
    } catch (e) { toast(e.message, true); setBusy(false); }
  }

  const status = lead.consent === 'given' ? <>Agreed to be contacted <small>· {lead.consentSource}{lead.consentAt ? ` · ${day(lead.consentAt)}` : ''}</small></>
    : lead.consent === 'withdrawn' ? <>Asked us to stop <small>{lead.consentAt ? `· ${day(lead.consentAt)}` : ''}</small></>
      : <>Consent not recorded</>;
  return (
    <div className="section">
      <div className="section-title">Consent and privacy</div>
      <div className="privacy-row">
        <span className={'consent-dot ' + (lead.consent ?? 'unknown')} aria-hidden="true" />
        <span className="grow">{status}{lead.dnd && <span className="badge badge-red" title={lead.dndSource ?? ''}>DND</span>}</span>
      </div>
      {canWork && (
        <div className="row-gap">
          {lead.consent !== 'given' && <button className="btn btn-sm" disabled={busy} onClick={() => setMode('given')}><Icon name="check" />They agreed</button>}
          {lead.consent !== 'withdrawn' && <button className="btn btn-sm" disabled={busy} onClick={() => window.confirm(`Record that ${lead.name} asked not to be contacted? Their drip messages stop and the callback is cleared.`) && save({ consent: 'withdrawn' }, 'Recorded: asked not to be contacted')}><Icon name="x" />Asked us to stop</button>}
          {!lead.dnd && <button className="btn btn-sm" disabled={busy} onClick={() => save({ dnd: true }, 'Marked DND')}><Icon name="bell" />Mark DND</button>}
          {lead.dnd && admin && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => window.confirm('Take this number off DND? Only do this if they asked to hear from you.') && save({ dnd: false }, 'No longer DND')}>Remove DND</button>}
          {admin && lead.consent && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => save({ consent: null }, 'Consent cleared')}>Clear</button>}
        </div>
      )}
      {admin && (
        <div className="row-gap" style={{ marginTop: 8 }}>
          <a className="btn btn-sm btn-ghost" href={`/api/leads/${lead.id}/privacy`} download><Icon name="download" />Download their data</a>
          <button className="btn btn-sm btn-ghost danger-text" onClick={openErase}><Icon name="trash" />Erase this person</button>
        </div>
      )}
      {mode === 'given' && (
        <Modal title={`How did ${lead.name.split(' ')[0]} agree?`} onClose={() => setMode(null)}>
          <div className="field"><label className="label" htmlFor="cs-src">They agreed by</label>
            <select id="cs-src" className="select" value={source} onChange={e => setSource(e.target.value)}>{CONSENT_SOURCES.map(s => <option key={s}>{s}</option>)}</select></div>
          <p className="hint">Today’s date and your name are saved with it.</p>
          <div className="row"><button className="btn" onClick={() => setMode(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => save({ consent: 'given', consentSource: source }, 'Consent recorded')}>Save</button></div>
        </Modal>
      )}
      {mode === 'erase' && (
        <Modal title={`Erase ${lead.name}?`} onClose={busy ? undefined : () => setMode(null)}>
          <p style={{ marginTop: 0 }}>This deletes the lead with its calls, notes, messages, tasks and meetings, for everyone in your company. <b>It can’t be undone.</b></p>
          {kept && (kept.deals > 0 || kept.bookings > 0) && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">
            {[kept.deals && `${kept.deals} deal${kept.deals === 1 ? '' : 's'}`, kept.bookings && `${kept.bookings} booking${kept.bookings === 1 ? '' : 's'}`].filter(Boolean).join(' and ')} with their invoices and receipts stay, because tax law requires keeping sale records. They will no longer link to this person.</div></div>}
          <p className="hint">Tip: download their data first if they asked for a copy.</p>
          <div className="field"><label className="label" htmlFor="er-typed">Type ERASE to confirm</label>
            <input id="er-typed" className="input" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoFocus /></div>
          <div className="row"><button className="btn" onClick={() => setMode(null)} disabled={busy}>Cancel</button>
            <button className="btn btn-danger" disabled={busy || typed.trim() !== 'ERASE' || !kept} onClick={erase}>{busy ? 'Erasing…' : 'Erase'}</button></div>
        </Modal>
      )}
    </div>
  );
}
