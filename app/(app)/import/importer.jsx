'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { api, isAdmin, leadsOthers, useSession, useToast } from '../../components/ui';
import { ACCEPT, FORMATS, analyseText, finalise, leadsFromTable, readFile } from '../../components/lead-parser';
import { SOURCES } from '../lead-tags';

const BATCH = 2000;
const PREVIEW_ROWS = 200;
const SAMPLE = `Name\tPhone\tBudget\tLocation
Rajesh Kumar\t+91 98765 43210\t80L\tWakad
Priya Sharma\t99887 76655\t1.2Cr\tBaner`;

export default function Importer() {
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const fullAdmin = isAdmin(user);
  const teamOn = user.access.features.team;

  const [tab, setTab] = useState('file');
  const [source, setSource] = useState(null);       // { label, result: { kind, sheets | leads } }
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState(null);
  const [keepDetails, setKeepDetails] = useState(true);
  const [removed, setRemoved] = useState(new Set());
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [over, setOver] = useState(false);
  const [team, setTeam] = useState([]);
  const [assignTo, setAssignTo] = useState(user.id);
  const [leadSource, setLeadSource] = useState('');
  const [leadTags, setLeadTags] = useState('');
  const [progress, setProgress] = useState(null);
  const [done, setDone] = useState(null);
  const fileInput = useRef();

  useEffect(() => { if (admin && teamOn) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin, teamOn]);

  const sheet = source?.result.kind === 'table' ? source.result.sheets[sheetIndex] : null;

  useEffect(() => { if (sheet) setMapping({ ...sheet.table.mapping }); }, [sheet]);

  const parsed = useMemo(() => {
    if (!source) return null;
    const raw = source.result.kind === 'table'
      ? (mapping && mapping.phone >= 0 ? leadsFromTable(sheet.table, mapping, keepDetails) : [])
      : source.result.leads;
    return finalise(raw);
  }, [source, sheet, mapping, keepDetails]);

  const ready = useMemo(() => (parsed ? parsed.ready.filter((_, i) => !removed.has(i)) : []), [parsed, removed]);
  const detailColumns = useMemo(() => [...new Set(ready.slice(0, PREVIEW_ROWS).flatMap(l => Object.keys(l.details || {})))].slice(0, 4), [ready]);

  function reset() {
    setSource(null); setSheetIndex(0); setMapping(null); setRemoved(new Set()); setError(''); setStatus(''); setDone(null); setProgress(null);
  }

  async function openFile(file) {
    if (!file) return;
    reset();
    setStatus('Reading ' + file.name + '…');
    try {
      const result = await readFile(file, setStatus);
      if (!result || (result.kind === 'lines' && !result.leads.length)) throw new Error('No phone numbers were found in this file. Try a clearer copy, or paste the numbers instead.');
      setSource({ label: file.name, result });
      setStatus('');
    } catch (e) {
      setStatus('');
      setError(e.message || 'This file could not be read.');
    }
  }

  async function readPaste(text = paste) {
    reset();
    if (!text.trim()) { setError('Paste some leads first.'); return; }
    const result = await analyseText(text);
    if (!result || (result.kind === 'lines' && !result.leads.length)) { setError('No phone numbers found in the pasted text.'); return; }
    setSource({ label: 'Pasted text', result });
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      setPaste(text);
      if (text.trim()) readPaste(text);
    } catch { setError('Your browser blocked clipboard access. Click in the box and press Ctrl+V (⌘V on Mac).'); }
  }

  async function addLeads() {
    setError('');
    const total = ready.length;
    let added = 0, duplicates = 0, invalid = 0;
    setProgress(0);
    try {
      for (let i = 0; i < total; i += BATCH) {
        const body = { leads: ready.slice(i, i + BATCH), source: (leadSource.trim() || source.label).slice(0, 60), tags: leadTags.split(',').map(t => t.trim()).filter(Boolean) };
        if (admin && teamOn) body.assignTo = assignTo || null;
        const r = await api('/api/leads/import', { method: 'POST', body });
        added += r.added; duplicates += r.duplicates; invalid += r.invalid;
        setProgress(Math.min(total, i + BATCH) / total);
      }
      setDone({ added, duplicates, invalid });
      setSource(null); setPaste('');
      toast(`${added.toLocaleString()} lead${added === 1 ? '' : 's'} added to your queue`);
    } catch (e) {
      setError((added ? `${added} leads were added before an error. ` : '') + e.message);
    } finally {
      setProgress(null);
    }
  }

  const columnSelect = (key, label, optional) => (
    <div>
      <label className="label" htmlFor={'map-' + key}>{label}</label>
      <select id={'map-' + key} className="select" value={mapping?.[key] ?? -1}
        onChange={e => { setRemoved(new Set()); setMapping(m => ({ ...m, [key]: Number(e.target.value) })); }}>
        {optional && <option value={-1}>— None —</option>}
        {!optional && (mapping?.[key] ?? -1) < 0 && <option value={-1}>Choose a column</option>}
        {sheet.table.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </select>
    </div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Import leads</div>
          <h1>Bring in leads from anywhere</h1>
          <p>Excel, CSV, PDF, a photo of your register, phone contacts or a Word file. Or just paste them.</p>
        </div>
        <div className="segmented">
          <button className={tab === 'file' ? 'on' : ''} onClick={() => setTab('file')}><Icon name="upload" size={15} />Upload a file</button>
          <button className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}><Icon name="clipboard" size={15} />Paste leads</button>
        </div>
      </div>

      {!user.access.active && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="lock" /><div className="grow">Importing is paused until a plan is active.</div></div>}

      {done && (
        <div className="card card-pad rise" style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="ico ico-brand" style={{ width: 52, height: 52, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Icon name="check" size={26} /></span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <h2 style={{ fontSize: 20 }}>{done.added.toLocaleString()} new lead{done.added === 1 ? '' : 's'} added</h2>
              <p className="hint">{done.duplicates ? `${done.duplicates.toLocaleString()} were already in your account and skipped. ` : ''}{done.invalid ? `${done.invalid} had invalid numbers.` : ''}</p>
            </div>
            <Link href="/" className="btn btn-primary btn-lg"><Icon name="phone" />Start calling</Link>
            <button className="btn btn-lg" onClick={() => setDone(null)}>Import more</button>
          </div>
        </div>
      )}

      {!source && !done && tab === 'file' && (
        <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0}
          onClick={() => fileInput.current?.click()}
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); openFile(e.dataTransfer.files[0]); }}>
          <div className="big">{status ? <span className="spinner" /> : <Icon name="upload" />}</div>
          <h3>{status || 'Drop a file here, or click to choose'}</h3>
          <p>{status ? 'Large scanned PDFs can take a minute. Files are read on this device.' : 'We find names, numbers and emails, skip duplicates and keep extra columns as lead details.'}</p>
          {!status && <span className="btn btn-primary btn-lg"><Icon name="file" />Choose file</span>}
          <div className="formats">{FORMATS.map(f => <span key={f}>{f}</span>)}</div>
          <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={e => { openFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
      )}

      {!source && !done && tab === 'paste' && (
        <div className="card card-pad paste-box">
          <label className="label" htmlFor="paste">Paste your leads</label>
          <p className="hint" style={{ marginBottom: 10 }}>Copy rows straight from Excel or Google Sheets (headers welcome), a WhatsApp chat, notes, or a plain list of numbers. Thousands at once is fine.</p>
          <textarea id="paste" className="textarea" value={paste} onChange={e => setPaste(e.target.value)} placeholder={SAMPLE} spellCheck={false} />
          <div className="paste-tools">
            <span className="hint">{paste ? `${paste.split(/\r?\n/).filter(l => l.trim()).length.toLocaleString()} lines` : 'Tip: in Excel select the Name and Phone columns, copy, then paste here.'}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" onClick={pasteFromClipboard}><Icon name="clipboard" />Paste from clipboard</button>
              <button className="btn btn-primary" onClick={() => readPaste()} disabled={!paste.trim()}><Icon name="arrow" />Review leads</button>
            </div>
          </div>
        </div>
      )}

      {error && <div className="notice danger" style={{ marginTop: 18 }}><Icon name="alert" /><div className="grow">{error}</div></div>}

      {source && parsed && (
        <div className="stack rise" style={{ marginTop: 4 }}>
          <div className="card">
            <div className="card-head">
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                <span className="ico ico-brand" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', flex: 'none' }}><Icon name={source.result.kind === 'table' ? 'table' : 'file'} size={19} /></span>
                <div style={{ minWidth: 0 }}><h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{source.label}</h2><span className="hint">Check the leads below, then add them to your queue.</span></div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={reset}><Icon name="x" />Start over</button>
            </div>
            <div className="card-pad stack">
              <div className="summary">
                <div className="ok"><b>{ready.length.toLocaleString()}</b><small>ready to add</small></div>
                <div><b>{parsed.repeats.toLocaleString()}</b><small>repeated in this {source.label === 'Pasted text' ? 'paste' : 'file'}</small></div>
                <div><b>{parsed.invalid.toLocaleString()}</b><small>rows without a valid number</small></div>
                {removed.size > 0 && <div><b>{removed.size}</b><small>removed by you</small></div>}
              </div>

              {sheet && mapping && (
                <div>
                  {source.result.sheets.length > 1 && (
                    <div className="field" style={{ maxWidth: 280 }}>
                      <label className="label" htmlFor="sheet">Sheet</label>
                      <select id="sheet" className="select" value={sheetIndex} onChange={e => { setRemoved(new Set()); setSheetIndex(Number(e.target.value)); }}>
                        {source.result.sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.table.data.length} rows)</option>)}
                      </select>
                    </div>
                  )}
                  <div className="section-title" style={{ marginBottom: 10 }}>Match your columns</div>
                  <div className="mapping">
                    {columnSelect('phone', 'Phone number')}
                    {columnSelect('name', 'Name', true)}
                    {columnSelect('last', 'Last name', true)}
                    {columnSelect('email', 'Email', true)}
                  </div>
                  <label className="toggle" style={{ marginTop: 14 }}>
                    <input type="checkbox" checked={keepDetails} onChange={e => setKeepDetails(e.target.checked)} />
                    Keep the other columns (budget, location, project…) as lead details
                  </label>
                  {mapping.phone < 0 && <p className="error-text" style={{ marginTop: 8 }}>Choose which column has the phone numbers.</p>}
                </div>
              )}

              <div className="import-labels">
                <div className="field">
                  <label className="label" htmlFor="imp-source">Where did these leads come from?</label>
                  <input id="imp-source" className="input" list="imp-sources" value={leadSource} onChange={e => setLeadSource(e.target.value)} maxLength={60} placeholder="e.g. Facebook ad, Website, 99acres" />
                  <datalist id="imp-sources">{SOURCES.map(x => <option key={x} value={x} />)}</datalist>
                  <span className="hint">A “Source” column in your file wins for its rows.</span>
                </div>
                <div className="field">
                  <label className="label" htmlFor="imp-tags">Tags for all of them (optional)</label>
                  <input id="imp-tags" className="input" value={leadTags} onChange={e => setLeadTags(e.target.value)} maxLength={200} placeholder="e.g. Diwali campaign, Pune" />
                  <span className="hint">Separate with commas. A “Tags” column is read too.</span>
                </div>
              </div>

              {ready.length > 0 && (
                <div className="table-wrap">
                  <table className="grid">
                    <thead><tr><th>#</th><th>Name</th><th>Phone</th><th>Email</th>{detailColumns.map(c => <th key={c}>{c}</th>)}<th aria-label="Remove" /></tr></thead>
                    <tbody>
                      {parsed.ready.slice(0, PREVIEW_ROWS).map((l, i) => removed.has(i) ? null : (
                        <tr key={i}>
                          <td className="num hint">{i + 1}</td>
                          <td>{l.name}</td>
                          <td className="num">{l.phone}</td>
                          <td>{l.email}</td>
                          {detailColumns.map(c => <td key={c}>{l.details?.[c]}</td>)}
                          <td><button className="btn btn-ghost btn-sm" aria-label={'Remove ' + l.name} onClick={() => setRemoved(r => new Set(r).add(i))}><Icon name="x" /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {parsed.ready.length > PREVIEW_ROWS && <p className="hint">Showing the first {PREVIEW_ROWS} of {parsed.ready.length.toLocaleString()} leads. All of them will be added.</p>}
            </div>

            <div className="save-bar">
              {admin && teamOn && team.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label className="label" htmlFor="assign" style={{ margin: 0 }}>Assign to</label>
                  <select id="assign" className="select" style={{ width: 200 }} value={assignTo ?? ''} onChange={e => setAssignTo(e.target.value)}>
                    {team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' (me)' : ''}</option>)}
                    {fullAdmin && <option value="auto">Share out automatically</option>}
                    {fullAdmin && <option value="">Unassigned</option>}
                  </select>
                </div>
              )}
              <span className="grow" />
              {progress !== null && <div className="progress" style={{ width: 160 }}><span style={{ width: progress * 100 + '%' }} /></div>}
              <button className="btn btn-primary btn-lg" disabled={!ready.length || progress !== null || !user.access.active} onClick={addLeads}>
                {progress !== null ? <span className="spinner" /> : <Icon name="plus" />}
                Add {ready.length.toLocaleString()} lead{ready.length === 1 ? '' : 's'} to queue
              </button>
            </div>
          </div>
        </div>
      )}

      {!source && !done && (
        <div className="stats" style={{ marginTop: 18 }}>
          <Tip icon="table" title="Excel & CSV" text="Any layout. We spot the name and phone columns." />
          <Tip icon="file" title="PDF" text="Typed or scanned. Scans are read with OCR." />
          <Tip icon="image" title="Photos" text="Snap a register or a list of visiting cards." />
          <Tip icon="users" title="Contacts & Word" text=".vcf exports from your phone and .docx files." />
        </div>
      )}
    </>
  );
}

function Tip({ icon, title, text }) {
  return (
    <div className="card stat">
      <span className="ico ico-brand"><Icon name={icon} /></span>
      <span><strong style={{ display: 'block' }}>{title}</strong><small>{text}</small></span>
    </div>
  );
}

