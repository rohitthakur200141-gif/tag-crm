'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, relativeTime, useToast } from '../../components/ui';

const KINDS = [['phone', 'Phone', 'phone'], ['computer', 'Computer', 'globe']];

// One person's phone and computer (lib/devices.js). Used in Settings (yourself) and on the Team page (admins).
// onRemove(device) removes one; canRemove(device) says whether its button shows.
export function DeviceList({ data, onRemove, canRemove, busy }) {
  return (
    <ul className="session-list">
      {KINDS.map(([kind, word, icon]) => {
        const d = data.devices.find(x => x.kind === kind);
        const a = data.allowance[kind];
        const changes = a.left > 0 ? `${a.left} change${a.left === 1 ? '' : 's'} left in ${data.windowDays} days`
          : `no changes left until ${new Date(a.nextAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
        return (
          <li key={kind}><Icon name={icon} size={16} />
            <span className="grow"><strong>{word}: {d ? d.label : 'none yet'}{d?.current && <span className="badge ok" style={{ marginLeft: 8 }}>This device</span>}</strong>
              <small>{[d && (d.signedIn ? `last active ${relativeTime(d.lastSeenAt)}` : 'signed out'), changes].filter(Boolean).join(' · ')}</small></span>
            {d && canRemove(d) && <button className="btn btn-sm" disabled={busy} onClick={() => onRemove(d)}>Remove</button>}</li>
        );
      })}
    </ul>
  );
}

// Your phone and computer, with sign out of the other one.
export default function Sessions() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/devices').then(setData).catch(() => setData(null));
  useEffect(() => { load(); }, []);
  async function remove(d) {
    if (!window.confirm(`Remove ${d.label}? It’s signed out now. Using it again needs a code from your email and counts as a change.`)) return;
    setBusy(true);
    try { await api(`/api/devices/${d.id}`, { method: 'DELETE' }); toast(`Removed ${d.label}`); load(); } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  if (!data) return null;
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div><h2>Your phone and computer</h2>
        <span className="hint">Your login works on one phone and one computer. A new one needs a code from your email, and you can change each {data.limit} times in {data.windowDays} days.</span></div></div>
      <div className="card-pad stack">
        <DeviceList data={data} busy={busy} onRemove={remove} canRemove={d => !d.current} />
        <p className="hint" style={{ margin: 0 }}>Lost your phone? Remove it here. Use a normal browser window, not a private or incognito one, or each visit counts as a new device. On iPhone, use either the home-screen app or Safari, not both.</p>
      </div>
    </section>
  );
}
