'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Empty, api } from '../../components/ui';
import { money } from '@/lib/deals';
import { dateText } from '../deal-editor';

// Money to collect (overdue and due in 30 days) and renewals coming up, across your deals.
export default function Collections() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/api/collections').then(setData).catch(() => setData({ dues: [], renewals: [], totals: { overdue: 0, upcoming: 0, receivedThisMonth: 0 } })); }, []);
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  return (
    <div className="stack">
      <div className="stats report-stats">
        <div className="card stat"><span className="ico ico-rose"><Icon name="alert" /></span><span><b className={data.totals.overdue ? 'loss-text' : ''}>{money(data.totals.overdue, true)}</b><small>Overdue to collect</small></span></div>
        <div className="card stat"><span className="ico ico-amber"><Icon name="clock" /></span><span><b>{money(data.totals.upcoming, true)}</b><small>Due in the next 30 days</small></span></div>
        <div className="card stat"><span className="ico ico-green"><Icon name="check" /></span><span><b>{money(data.totals.receivedThisMonth, true)}</b><small>Received this month</small></span></div>
        <div className="card stat"><span className="ico ico-violet"><Icon name="calendar" /></span><span><b>{data.renewals.length}</b><small>Renewals in 60 days</small></span></div>
      </div>
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="card" /></div><div className="grow"><h2>Payments to collect</h2><span className="hint">Instalments not fully paid. Tap one to open its deal.</span></div></div>
        {data.dues.length === 0 ? <Empty icon="check" title="Nothing due">Add a payment plan on a deal’s Payments tab and dues show up here.</Empty> : (
          <ul className="doc-list">{data.dues.map(i => (
            <li key={i.id}><Link className="grow due-link" href={`/deals/${i.dealId}?tab=payments`}><strong>{i.title} · {i.name}</strong><small>{[i.leadName, i.ownerName, `due ${dateText(i.dueDate)}`].filter(Boolean).join(' · ')}</small></Link>
              <b className={i.overdue ? 'loss-text' : ''}>{money(i.due, true)}</b><span className={'pill inst-' + (i.overdue ? 'overdue' : 'due')}>{i.overdue ? 'Overdue' : 'Due'}</span></li>
          ))}</ul>
        )}
      </div>
      <div className="card">
        <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div className="grow"><h2>Renewals</h2><span className="hint">Won deals that renew soon. Set the date on a deal’s After sale tab.</span></div></div>
        {data.renewals.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>No renewals in the next 60 days.</p> : (
          <ul className="doc-list">{data.renewals.map(r => (
            <li key={r.dealId}><Link className="grow due-link" href={`/deals/${r.dealId}?tab=after`}><strong>{r.title}</strong><small>{[r.leadName, r.ownerName, `${r.missed ? 'was due' : 'renews'} ${dateText(r.renewalDate)}`].filter(Boolean).join(' · ')}</small></Link>
              <b>{money(r.value, true)}</b><span className={'pill inst-' + (r.missed ? 'overdue' : 'due')}>{r.missed ? 'Missed' : 'Coming up'}</span></li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}
