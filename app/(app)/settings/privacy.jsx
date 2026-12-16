'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { api, useToast } from '../../components/ui';
import { RETENTION_ACTIONS, RETENTION_MONTHS } from '@/lib/security-rules';

// Privacy and DND (India's DPDP Act 2023 and TRAI's Do Not Disturb rules). Owners and admins.
export default function PrivacySettings() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/company/privacy').then(x => { setD(x); setNotice(x.privacy.notice); }).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (!d) return null;
  const p = d.privacy;
  async function save(change) {
    try { await api('/api/company/privacy', { method: 'PATCH', body: change }); toast('Saved'); load(); } catch (e) { toast(e.message, true); }
  }
  async function runNow() {
    if (!window.confirm(`${p.retentionAction === 'delete' ? 'Delete' : 'Remove the personal details of'} ${d.due} old lost lead${d.due === 1 ? '' : 's'} now? This can’t be undone.`)) return;
    setBusy(true);
    try { const r = await api('/api/company/privacy', { method: 'POST', body: { action: 'retention' } }); toast(`${r.done} lead${r.done === 1 ? '' : 's'} done`); load(); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  const c = d.counts;
  return (
    <section className="card settings-card wide-card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div><h2>Privacy and DND</h2>
        <span className="hint">India’s data law (DPDP Act 2023) and the Do Not Disturb rules. Settings for your whole company.</span></div></div>
      <div className="card-pad stack">
        <div className="privacy-stats">
          <div><b>{c.given}</b><small>agreed to be contacted</small></div>
          <div><b>{c.unknown}</b><small>consent not recorded</small></div>
          <div><b>{c.withdrawn}</b><small>asked us to stop</small></div>
          <div><b>{c.dnd}</b><small>on DND</small></div>
        </div>

        <h3 className="sub-head">Consent notice on your enquiry form</h3>
        <div className="field">
          <textarea className="textarea" rows={3} maxLength={600} value={notice} onChange={e => setNotice(e.target.value)} aria-label="Consent notice" />
          <small className="hint">People must tick this before they can send your website form. <code>{'{company}'}</code> becomes your company name. Leads who tick it are saved as “agreed”, with the date. Facebook and Google lead forms have their own notice, so those leads are saved as agreed too.</small>
        </div>
        <div className="row-gap">
          <button className="btn btn-sm btn-primary" disabled={notice.trim() === p.notice} onClick={() => save({ notice })}>Save notice</button>
          <button className="btn btn-sm btn-ghost" onClick={() => { setNotice(p.defaultNotice); save({ notice: '' }); }}>Use the standard notice</button>
        </div>

        <h3 className="sub-head">Old lost leads</h3>
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="pv-act">What to do with them</label>
            <select id="pv-act" className="select" value={p.retentionAction} onChange={e => save({ retentionAction: e.target.value })}>
              {RETENTION_ACTIONS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select></div>
          <div className="field"><label className="label" htmlFor="pv-mo">After no activity for</label>
            <select id="pv-mo" className="select" value={p.retentionMonths} disabled={p.retentionAction === 'off'} onChange={e => save({ retentionMonths: Number(e.target.value) })}>
              {RETENTION_MONTHS.map(m => <option key={m} value={m}>{m} months</option>)}
            </select></div>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Only leads in a “lost” or “wrong number” stage, with no deal or booking, are touched. Runs every night.
          {p.retentionAction === 'anonymise' && ' Name, number, email, details and call notes are removed; the lead still counts in reports.'}
          {p.retentionAction !== 'off' && <> <b>{d.due}</b> lead{d.due === 1 ? ' is' : 's are'} due now.</>}
          {c.removed > 0 && <> {c.removed} removed so far.</>}
        </p>
        {p.retentionAction !== 'off' && d.due > 0 && <div><button className="btn btn-sm" disabled={busy} onClick={runNow}><Icon name="trash" />Do it now</button></div>}

        <h3 className="sub-head">DND scrub list</h3>
        <DndList onChange={load} />

        <h3 className="sub-head">When someone asks about their data</h3>
        <p className="hint" style={{ margin: 0 }}>
          Open their lead and use <b>Consent and privacy</b>: <b>Download their data</b> gives you a file to send them; <b>Erase</b> deletes them.
          Deals, bookings and receipts are kept because tax law requires it. Every download, erase and consent change is in the activity log (Team → Activity).
        </p>
      </div>
    </section>
  );
}

// Upload numbers registered on the national Do Not Call list (NCPR) or people who asked not to be called.
function DndList({ onChange }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const load = () => api('/api/company/dnd').then(setD).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (!d) return null;

  async function send(text, replace = false) {
    // Any run of 10+ digits (with spaces, dashes or +91) is a number.
    // Several numbers run together on one line ("9876543210 9123456789") are split back into 10-digit numbers.
    const numbers = (String(text).match(/\+?\d[\d \t-]{8,}\d/g) ?? []).map(n => n.replace(/\D/g, ''))
      .flatMap(n => (n.length > 15 && n.length % 10 === 0 ? n.match(/\d{10}/g) : [n])).filter(n => n.length >= 10);
    if (!numbers.length) { toast('No phone numbers found. Each needs at least 10 digits.', true); return; }
    setBusy(true);
    try {
      const r = await api('/api/company/dnd', { method: 'POST', body: { numbers, replace } });
      toast(`${r.added} number${r.added === 1 ? '' : 's'} on the list. ${r.marked} lead${r.marked === 1 ? '' : 's'} marked DND.`);
      setPaste(''); load(); onChange();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 20e6) { toast('That file is too big (20 MB at most).', true); return; }
    if (!/\.(csv|txt)$/i.test(f.name)) { toast('Use a .csv or .txt file. In Excel: File → Save As → CSV.', true); return; }
    send(await f.text());
  }
  async function clear() {
    if (!window.confirm('Empty the DND list? Leads marked DND only because of the list will no longer be DND. Leads marked by hand stay DND.')) return;
    try { const r = await api('/api/company/dnd', { method: 'DELETE' }); toast(`List emptied. ${r.freed} lead${r.freed === 1 ? '' : 's'} no longer DND.`); load(); onChange(); }
    catch (e) { toast(e.message, true); }
  }
  return (
    <>
      <p className="hint" style={{ margin: 0 }}>
        {d.numbers ? <><b>{d.numbers.toLocaleString('en-IN')}</b> number{d.numbers === 1 ? '' : 's'} on your list. </> : 'Your list is empty. '}
        Leads with these numbers are marked DND now and whenever they arrive later. Your team sees a warning before calling or messaging them, and automatic messages to them are not sent.
      </p>
      <textarea className="textarea" rows={2} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste numbers here, any format, one or many per line" aria-label="Numbers to add" />
      <div className="row-gap">
        <button className="btn btn-sm btn-primary" disabled={busy || !paste.trim()} onClick={() => send(paste)}><Icon name="plus" />Add these</button>
        <button className="btn btn-sm" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" />Upload a file (.csv or .txt)</button>
        <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={pick} />
        {d.numbers > 0 && <button className="btn btn-sm btn-ghost danger-text" disabled={busy} onClick={clear}>Empty the list</button>}
      </div>
      <p className="hint" style={{ margin: 0 }}>Telecom rules say businesses must not make sales calls to numbers on the national DND register (NCPR). Telecom providers and some telemarketing services can check a list against it for you; upload the DND numbers they give back here.</p>
    </>
  );
}
