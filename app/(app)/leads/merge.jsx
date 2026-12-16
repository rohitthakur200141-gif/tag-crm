'use client';
import { useMemo, useState } from 'react';
import Icon from '../../components/icons';
import { Avatar, Modal, StatusPill, api, useToast } from '../../components/ui';
import { TagChip, showSource } from '../lead-tags';

const IGNORED = 'tag.crm.not-duplicates';
const normName = n => n.toLowerCase().normalize('NFKD').replace(/[^a-zऀ-ॿ ]/g, ' ').replace(/\s+/g, ' ').trim();
const groupKey = ids => [...ids].sort().join(',');

// The lead to keep by default: most calls, then the oldest.
const bestKeeper = list => [...list].sort((a, b) => (b.calls || 0) - (a.calls || 0) || new Date(a.createdAt) - new Date(b.createdAt))[0];

// Groups of leads that look like the same person: same email, or the same full name.
// (The same number can't be saved twice, so numbers are already unique.)
export function findDuplicates(leads) {
  const groups = [];
  const used = new Set();
  const byEmail = new Map(), byName = new Map();
  for (const l of leads) {
    if (l.email) { const k = l.email.trim().toLowerCase(); byEmail.set(k, [...(byEmail.get(k) ?? []), l]); }
    const n = normName(l.name);
    if (n.split(' ').length >= 2 && n.length >= 6) byName.set(n, [...(byName.get(n) ?? []), l]);
  }
  for (const [k, list] of byEmail) if (list.length > 1) { groups.push({ why: `Same email: ${k}`, strong: true, leads: list }); list.forEach(l => used.add(l.id)); }
  for (const list of byName.values()) {
    const left = list.filter(l => !used.has(l.id));
    if (left.length > 1) groups.push({ why: `Same name: ${left[0].name}`, strong: false, leads: left.slice(0, 10) });
  }
  return groups;
}

function Choice({ leads, keep, setKeep }) {
  return (
    <div className="merge-list">
      {leads.map(l => (
        <label key={l.id} className={'merge-option' + (keep === l.id ? ' on' : '')}>
          <input type="radio" checked={keep === l.id} onChange={() => setKeep(l.id)} aria-label={'Keep ' + l.name} />
          <Avatar name={l.name} size="sm" />
          <span className="grow">
            <strong>{l.name}</strong>
            <small>{l.phone}{l.email ? ' · ' + l.email : ''}</small>
            <span className="merge-meta">
              <StatusPill status={l.status} />
              <span>{l.calls || 0} call{l.calls === 1 ? '' : 's'}</span>
              {showSource(l.source) && <span>{showSource(l.source)}</span>}
              {l.assignedName && <span>{l.assignedName}</span>}
              {(l.tags ?? []).slice(0, 3).map(t => <TagChip key={t} tag={t} />)}
            </span>
          </span>
          {keep === l.id && <span className="pill ok">Keep</span>}
        </label>
      ))}
    </div>
  );
}

async function merge(keep, leads) {
  return api('/api/leads/merge', { method: 'POST', body: { keepId: keep, ids: leads.map(l => l.id).filter(id => id !== keep) } });
}

const HOW = 'Calls, notes, reminders and sent brochures from the others move to the one you keep. Their numbers and emails are saved under “Other phone” and “Other email”, and tags are combined. The others are then removed.';

// Merge leads the user picked by hand.
export function MergeDialog({ leads, onClose, onDone }) {
  const toast = useToast();
  const [keep, setKeep] = useState(() => bestKeeper(leads).id);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { const r = await merge(keep, leads); toast(`Merged ${r.merged + 1} leads into ${r.lead.name}`); await onDone(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  return (
    <Modal title={`Merge ${leads.length} leads into one`} onClose={onClose} wide>
      <p className="hint" style={{ marginTop: 0 }}>Pick the one to keep. {HOW}</p>
      <Choice leads={leads} keep={keep} setKeep={setKeep} />
      <div className="row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={go}><Icon name="merge" />{busy ? 'Merging…' : 'Merge'}</button></div>
    </Modal>
  );
}

// Suggested duplicates across all leads.
export function Duplicates({ leads, canWork, onClose, onMerged }) {
  const toast = useToast();
  const [ignored, setIgnored] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(IGNORED) || '[]')); } catch { return new Set(); } });
  const groups = useMemo(() => findDuplicates(leads).filter(g => !ignored.has(groupKey(g.leads.map(l => l.id)))), [leads, ignored]);
  const [keeps, setKeeps] = useState({});
  const [busy, setBusy] = useState('');

  function notSame(g) {
    const next = new Set(ignored).add(groupKey(g.leads.map(l => l.id)));
    setIgnored(next);
    localStorage.setItem(IGNORED, JSON.stringify([...next].slice(-500)));
  }
  async function go(g) {
    const key = groupKey(g.leads.map(l => l.id));
    const keep = keeps[key] ?? bestKeeper(g.leads).id;
    setBusy(key);
    try { const r = await merge(keep, g.leads); toast(`Merged into ${r.lead.name}`); await onMerged(); }
    catch (e) { toast(e.message, true); }
    setBusy('');
  }

  return (
    <Modal title="Possible duplicates" onClose={onClose} wide>
      {groups.length === 0 ? (
        <div className="dupes-empty"><span className="verify-ico ok"><Icon name="check" size={22} /></span><p><b>No duplicates found.</b> No two leads share an email or a full name. (The same number can never be saved twice.)</p></div>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0 }}>{groups.length} group{groups.length === 1 ? '' : 's'} found. {HOW}</p>
          <div className="dupe-groups">
            {groups.map(g => {
              const key = groupKey(g.leads.map(l => l.id));
              return (
                <div key={key} className="dupe-group">
                  <div className="dupe-head"><span className={'pill ' + (g.strong ? 'ok' : 'warn')}>{g.strong ? 'Very likely' : 'Maybe'}</span><span className="hint">{g.why}</span></div>
                  <Choice leads={g.leads} keep={keeps[key] ?? bestKeeper(g.leads).id} setKeep={id => setKeeps(k => ({ ...k, [key]: id }))} />
                  <div className="row-gap" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn btn-sm btn-ghost" onClick={() => notSame(g)}>Not the same person</button>
                    <button className="btn btn-sm btn-primary" disabled={!canWork || busy === key} onClick={() => go(g)}><Icon name="merge" />{busy === key ? 'Merging…' : 'Merge these'}</button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <div className="row"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
