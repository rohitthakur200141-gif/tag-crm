'use client';
import { useState } from 'react';
import Icon from '../../components/icons';
import { BarChart, SERIES } from '../../components/charts';
import { Kpi, Panel } from '../../components/stat-cards';
import { excel } from '../../(app)/reports/tabs';
import { ROLES } from '@/lib/admin-kinds';
import { Card, Chips, CompanyLink, Head, List, Loaded, PersonCell, Reach, SearchBox, Seen, dayOf, dayShort, minutesText, n, timeOf, todayKey, useLoad } from '../parts';

const move = (day, by) => new Date(Date.parse(day) + by * 864e5).toISOString().slice(0, 10);
const long = day => new Date(day + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const short = day => new Date(day + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const hour = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

// Who used TAG CRM on a day, and who didn't.
export default function Active({ start }) {
  const [day, setDay] = useState('');
  const [show, setShow] = useState(start);
  const [q, setQ] = useState('');
  const from = useLoad('/api/admin/activity' + (day ? '?day=' + day : ''));
  const today = from.data?.today ?? todayKey(), at = day || today;
  const go = d => setDay(d >= today ? '' : d);
  return (
    <>
      <Head eyebrow="People" title={<>Who is <em>active</em></>}
        right={<div className="adm-day"><button className="icon-btn" onClick={() => go(move(at, -1))} aria-label="The day before"><Icon name="arrow" className="flip" /></button>
          <input className="input" type="date" value={at} max={today} onChange={e => e.target.value && go(e.target.value)} aria-label="Day" />
          <button className="icon-btn" onClick={() => go(move(at, 1))} disabled={at >= today} aria-label="The day after"><Icon name="arrow" /></button>
          {day && <button className="btn btn-sm" onClick={() => setDay('')}>Today</button>}</div>}>
        {at === today ? 'Today' : long(at)}: who opened TAG CRM, and who did not.
      </Head>
      <Loaded from={from} what="the list">{d => {
        const is = d.day === d.today, word = is ? 'today' : `on ${short(d.day)}`, min = d.active.reduce((a, p) => a + p.minutes, 0), needle = q.toLowerCase();
        const match = p => !needle || [p.name, p.email, p.company, p.phone].some(v => String(v ?? '').toLowerCase().includes(needle));
        const rows = (show === 'active' ? d.active : d.away).filter(match);
        return (
          <>
            <div className="kpis">
              <Kpi icon="check" tone="green" value={n(d.active.length)} label={`Active ${word}`}><span className="growth">{is ? <span className="adm-online">{n(d.active.filter(p => p.online).length)} online now</span> : `of ${n(d.active.length + d.away.length)} people`}</span></Kpi>
              <Kpi icon="clock" tone="amber" value={n(d.away.length)} label={`Not active ${word}`}><span className="growth">{n(d.away.filter(p => !p.lastActive).length)} have never used it</span></Kpi>
              <Kpi icon="spark" tone="brand" value={d.active.length ? minutesText(Math.round(min / d.active.length)) : '0 min'} label="Time each person spent"><span className="growth">About, on average</span></Kpi>
              <Kpi icon="phone" tone="blue" value={n(d.active.reduce((a, p) => a + p.calls, 0))} label={`Calls noted ${word}`}><span className="growth">by {n(d.active.filter(p => p.calls).length)} of them</span></Kpi>
            </div>
            <div className="an-grid">
              <Panel icon="chart" title="Last 30 days" hint="Press a day to open it." table={{ head: ['Day', 'Active', 'Not active'], rows: [...d.series].reverse().map(x => [long(x.day), n(x.active), n(x.away)]) }}>
                <BarChart data={d.series} least={4} format={n} label="People active and not active each day" selected={d.day} onPick={x => go(x.day)} keyOf={x => x.day} labelOf={x => short(x.day)} titleOf={x => long(x.day)}
                  series={[{ key: 'active', label: 'Active', color: SERIES.blue }, { key: 'away', label: 'Not active', color: '#8494b2' }]} />
              </Panel>
              <Panel icon="clock" title="Hours of the day" hint={`People using it in each hour, ${is ? 'today' : short(d.day)}.`} empty={!d.active.length && 'Nobody was active on this day.'} table={{ head: ['Hour', 'People'], rows: d.hours.filter(h => h.people).map(h => [`${hour(h.hour)} to ${hour((h.hour + 1) % 24)}`, n(h.people)]) }}>
                <BarChart data={d.hours.slice(d.hours.some(h => h.hour < 6 && h.people) ? 0 : 6)} least={4} format={n} label="People by hour" keyOf={x => x.hour} labelOf={x => hour(x.hour).replace(' ', '')} titleOf={x => `${hour(x.hour)} to ${hour((x.hour + 1) % 24)}`} series={[{ key: 'people', label: 'People', color: SERIES.blue }]} />
              </Panel>
            </div>
            <Card icon="users" title={show === 'active' ? `Active ${word}` : `Not active ${word}`} hint={show === 'active' ? 'Newest first. Tap a name for everything about them.' : 'Send them a message to bring them back.'}
              right={<button className="btn btn-sm" onClick={() => excel(`tag-crm-active-${d.day}.xlsx`, sheets(d))}><Icon name="download" />Excel</button>}>
              <div className="filter-bar">
                <Chips label="Show" options={{ active: 'Active', away: 'Not active' }} counts={{ active: d.active.length, away: d.away.length }} value={show} onChange={setShow} />
                <SearchBox placeholder="Find a name, company or number" onChange={setQ} />
              </div>
              <List rows={rows} empty={q ? 'Nobody matches.' : show === 'active' ? 'Nobody was active on this day.' : 'Everyone was active. Well done.'} cols={show === 'active' ? [
                { head: 'Person', main: true, cell: p => <PersonCell p={p} /> },
                { head: 'Company', cell: p => <CompanyLink id={p.companyId} name={p.company}>{ROLES[p.role]}</CompanyLink> },
                { head: 'First seen', cell: p => timeOf(p.firstAt) },
                { head: 'Last seen', cell: p => (p.online ? <Seen at={p.lastAt} /> : timeOf(p.lastAt)) },
                { head: 'About', num: true, cell: p => minutesText(p.minutes) },
                { head: 'Calls', num: true, cell: p => n(p.calls) },
                { head: 'Contact', last: true, cell: p => <Reach name={p.name} phone={p.phone} email={p.email} /> },
              ] : [
                { head: 'Person', main: true, cell: p => <PersonCell p={p} /> },
                { head: 'Company', cell: p => <CompanyLink id={p.companyId} name={p.company}>{ROLES[p.role]}</CompanyLink> },
                { head: 'Last here', cell: p => <Seen at={p.lastActive} /> },
                { head: 'Joined', cell: p => dayShort(p.joined) },
                { head: 'Contact', last: true, cell: p => <Reach name={p.name} phone={p.phone} email={p.email} /> },
              ]} />
            </Card>
          </>
        );
      }}</Loaded>
    </>
  );
}

const sheets = d => ({
  Active: d.active.map(p => ({ Name: p.name, Phone: p.phone ?? '', Email: p.email, Company: p.company, Role: ROLES[p.role], 'First seen': timeOf(p.firstAt), 'Last seen': timeOf(p.lastAt), 'Minutes (about)': p.minutes, Calls: p.calls })),
  'Not active': d.away.map(p => ({ Name: p.name, Phone: p.phone ?? '', Email: p.email, Company: p.company, Role: ROLES[p.role], 'Last here': p.lastActive ? dayOf(p.lastActive) : 'Never', Joined: dayOf(p.joined) })),
  'Last 30 days': d.series.map(x => ({ Day: x.day, Active: x.active, 'Not active': x.away })),
});
