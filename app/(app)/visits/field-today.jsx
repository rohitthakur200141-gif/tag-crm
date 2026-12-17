'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { api, useSession } from '../../components/ui';
import { setupOf } from '@/lib/industries';
import { distanceText, mapLink } from '@/lib/field-kinds';
import { visitHour } from './visit-ui';

// For owners, admins and managers with GPS check-in on: who is in the field today, and each person's check-in rate.
export default function FieldToday({ refresh }) {
  const user = useSession();
  const { terms } = setupOf(user);
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  useEffect(() => { api(`/api/visits/field?days=${days}`).then(setData).catch(() => setData(null)); }, [days, refresh]);
  if (!data) return null;
  const now = Date.now();
  const state = v => {
    if (v.status === 'done' && !v.arrivedAt) return ['Done, no check-in', 'late'];
    if (v.leftAt) return [v.far ? 'Done · far from pin' : 'Done', v.far ? 'late' : 'done'];
    if (v.arrivedAt) return [v.far ? 'On site · far from pin' : 'On site', v.far ? 'late' : 'scheduled'];
    if (v.status === 'no_show') return ['Didn’t come', 'no_show'];
    return new Date(v.scheduledAt).getTime() + 30 * 6e4 < now ? ['Not checked in', 'late'] : ['Coming up', 'scheduled'];
  };
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name="pin" /></div><div className="grow"><h2>In the field today</h2>
        <span className="hint">GPS check-ins for today’s {terms.meetings}. Location is taken only when someone taps “I’ve arrived” or “Leaving”.</span></div></div>
      {data.today.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>No {terms.meetings} today.</p> : (
        <ul className="visit-list">
          {data.today.map(v => {
            const [label, tone] = state(v);
            return (
              <li key={v.id} className="visit-row">
                <span className="visit-time"><b>{visitHour(v.scheduledAt)}</b><small>{v.userName ?? 'No one'}</small></span>
                <span className="grow"><strong><Link href={`/?lead=${v.leadId}`}>{v.leadName}</Link></strong>
                  <small>{[v.projectName, v.arrivedAt && `arrived ${visitHour(v.arrivedAt)}`, v.leftAt && `left ${visitHour(v.leftAt)}`,
                    v.arriveDistance != null && `${distanceText(v.arriveDistance)} from the pin`, v.arrivedAt && v.arriveDistance == null && 'no map pin'].filter(Boolean).join(' · ')}
                    {v.arrivedAt && <> · <a href={mapLink(v.arriveLat, v.arriveLng)} target="_blank" rel="noopener noreferrer">map</a></>}</small></span>
                <span className={'pill visit-status ' + tone}>{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      {data.people.length > 0 && (
        <div className="card-pad">
          <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>Check-in rate</strong>
            <div className="segmented small" role="tablist" aria-label="Period">{[7, 30, 90].map(d => <button key={d} role="tab" aria-selected={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} days</button>)}</div>
          </div>
          <div className="table-wrap"><table className="grid">
            <thead><tr><th>Person</th><th>{terms.Meetings}</th><th>Checked in</th><th>Far from pin</th><th>Average stay</th></tr></thead>
            <tbody>{data.people.map(p => (
              <tr key={p.id}><td>{p.name}</td><td>{p.visits}</td><td><b>{p.rate}%</b> <span className="hint">({p.checkedIn})</span></td><td>{p.far}</td>
                <td>{p.avgMinutes != null ? `${p.avgMinutes} min` : '–'}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="hint" style={{ margin: '8px 0 0' }}>Counts {terms.meetings} whose time has passed in the last {data.days} days (not cancelled).</p>
        </div>
      )}
    </div>
  );
}
