'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, relativeTime, useToast } from '../../components/ui';

// A rough device name from the browser's description.
function device(ua) {
  const s = String(ua ?? '');
  const os = /iPhone|iPad/.test(s) ? 'iPhone / iPad' : /Android/.test(s) ? 'Android' : /Mac OS X/.test(s) ? 'Mac' : /Windows/.test(s) ? 'Windows' : /Linux/.test(s) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(s) ? 'Edge' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : s ? 'Browser' : '';
  return [browser, os].filter(Boolean).join(' on ');
}

// Where you're signed in, with sign out of other devices.
export default function Sessions() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const load = () => api('/api/sessions').then(d => setList(d.sessions)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  async function endOne(s) {
    try { await api(`/api/sessions/${s.id}`, { method: 'DELETE' }); toast('Signed out of that device'); load(); } catch (e) { toast(e.message, true); }
  }
  async function endAll() {
    try { const r = await api('/api/sessions', { method: 'DELETE' }); toast(`Signed out of ${r.ended} other device${r.ended === 1 ? '' : 's'}`); load(); } catch (e) { toast(e.message, true); }
  }
  if (!list) return null;
  const others = list.filter(s => !s.current).length;
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div><h2>Where you’re signed in</h2>
        <span className="hint">Lost a phone, or used a shared computer? Sign out there.</span></div></div>
      <div className="card-pad stack">
        <ul className="session-list">
          {list.map(s => (
            <li key={s.id}><Icon name={/iPhone|Android/.test(s.userAgent ?? '') ? 'phone' : 'globe'} size={16} />
              <span className="grow"><strong>{device(s.userAgent)}{s.current && <span className="badge ok" style={{ marginLeft: 8 }}>This device</span>}</strong>
                <small>{[s.ip, `signed in ${relativeTime(s.createdAt)}`, `last active ${relativeTime(s.lastSeenAt)}`].filter(Boolean).join(' · ')}</small></span>
              {!s.current && <button className="btn btn-sm" onClick={() => endOne(s)}>Sign out</button>}</li>
          ))}
        </ul>
        {others > 0 && <div><button className="btn btn-danger" onClick={endAll}><Icon name="logout" />Sign out everywhere else</button></div>}
      </div>
    </section>
  );
}
