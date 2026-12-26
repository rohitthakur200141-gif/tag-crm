'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Avatar, Empty, api, relativeTime, useSession } from '../../components/ui';
import { BarChart, SERIES } from '../../components/charts';
import { money } from '@/lib/deals';
import { Tile } from './reports';

// ---------- shared: date range, loading, Excel ----------
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
export const PRESETS = [
  ['today', 'Today', () => [daysAgo(0), daysAgo(0)]],
  ['7d', 'Last 7 days', () => [daysAgo(6), daysAgo(0)]],
  ['30d', 'Last 30 days', () => [daysAgo(29), daysAgo(0)]],
  ['month', 'This month', () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), daysAgo(0)]; }],
  ['last', 'Last month', () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; }],
  ['90d', 'Last 90 days', () => [daysAgo(89), daysAgo(0)]],
];
const dayLabel = key => new Date(key + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const count = v => Number(v ?? 0).toLocaleString('en-IN');
const pct = v => (v === null || v === undefined ? '–' : v + '%');
const talk = s => (!s ? '0 min' : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : s >= 60 ? `${Math.round(s / 60)} min` : `${s}s`);
// 7 am to 10 pm, and more only when somebody called earlier or later.
const workHours = all => { const on = all.filter(h => h.calls).map(h => h.hour); return all.filter(h => h.hour >= Math.min(7, ...on) && h.hour <= Math.max(22, ...on)); };
const hourLabel = h => (h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : h - 12 + 'p');

export function RangeBar({ range, setRange, onExcel, busy }) {
  const user = useSession();
  // Dates are written in the browser's language, so they're drawn only once the page is in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const custom = range.preset === 'custom';
  return (
    <div className="card card-pad report-bar range-bar">
      <div className="range-presets">
        <select className="select" value={range.preset} aria-label="Period" onChange={e => {
          const p = PRESETS.find(x => x[0] === e.target.value);
          setRange(p ? { preset: p[0], from: p[2]()[0], to: p[2]()[1] } : { ...range, preset: 'custom' });
        }}>
          {PRESETS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="custom">Choose dates…</option>
        </select>
        {custom && <>
          <input className="input" type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} aria-label="From" />
          <span className="hint">to</span>
          <input className="input" type="date" value={range.to} min={range.from} max={daysAgo(0)} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} aria-label="To" />
        </>}
        {!custom && mounted && <span className="hint">{dayLabel(range.from)}{range.from !== range.to ? ` – ${dayLabel(range.to)}` : ''}</span>}
      </div>
      {user.perms?.export && <button className="btn btn-sm" onClick={onExcel} disabled={busy}><Icon name="download" />Excel</button>}
    </div>
  );
}

function useReport(kind, range, person) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    api(`/api/reports/${kind}?from=${range.from}&to=${range.to}&person=${person}`).then(d => live && setData(d)).catch(e => { if (live) { setError(e.message); setData(x => x ?? false); } });
    return () => { live = false; };
  }, [kind, range.from, range.to, person]);
  return { data, error };
}

export async function excel(name, sheets) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [title, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Nothing in this period' }]), title.slice(0, 31));
  XLSX.writeFile(book, name);
}

function Loading({ data, error, children }) {
  if (error && !data) return <div className="notice danger"><Icon name="alert" /><div className="grow">{error}</div></div>;
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Loading report…</div>;
  return children;
}

function Card({ icon, title, hint, right, children, pad = false }) {
  return (
    <div className="card">
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>{right}</div>
      {pad ? <div className="card-pad">{children}</div> : children}
    </div>
  );
}

// Horizontal bars with the number written on each, so no hover is needed.
export function HBars({ rows, max, color = SERIES.blue, format = count }) {
  const top = max ?? Math.max(1, ...rows.map(r => r.value));
  return (
    <ul className="hbars">
      {rows.map(r => (
        <li key={r.label}>
          <span className="hb-label">{r.dot && <i style={{ background: r.dot }} />}{r.label}</span>
          <span className="hb-track"><span className="hb-fill" style={{ width: `${Math.max(r.value ? 2 : 0, (r.value / top) * 100)}%`, background: r.color ?? color }} /></span>
          <span className="hb-value">{format(r.value)}{r.note && <small>{r.note}</small>}</span>
        </li>
      ))}
    </ul>
  );
}

const fileName = (kind, range, who) => `TAG ${kind} ${range.from} to ${range.to}${who ? ' ' + who : ''}.xlsx`;

// ---------- calls ----------
export function CallsTab({ range, setRange, person, who }) {
  const { data, error } = useReport('calls', range, person);
  const [view, setView] = useState('chart');
  const s = data?.summary;
  const download = () => excel(fileName('calls', range, who), {
    'By day': data.days.map(d => ({ Day: d.day, Calls: d.calls, Connected: d.connected })),
    'By person': data.people.map(p => ({ Name: p.name, Calls: p.calls, Connected: p.connected, 'Connect rate %': p.connectRate ?? '', 'Talk time (min)': Math.round(p.talkSeconds / 60),
      'Average call (sec)': p.averageSeconds ?? '', 'Days calling': p.activeDays, 'Calls per day': p.perDay, 'Leads called': p.leads })),
    'By hour': data.hours.map(h => ({ Hour: `${h.hour}:00`, Calls: h.calls, Connected: h.connected })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="phone" tone="brand" value={count(s.calls)} label={`Calls · about ${s.perDay} a day when calling`} />
            <Tile icon="check" tone="green" value={pct(s.connectRate)} label={`Connected · ${count(s.connected)} calls`} />
            <Tile icon="clock" tone="blue" value={talk(s.talkSeconds)} label="Talk time" />
            <Tile icon="spark" tone="violet" value={s.averageSeconds === null ? '–' : talk(s.averageSeconds)} label="Average call" />
          </div>
          <Card icon="chart" title="Calls per day" hint="Tap a bar for the numbers."
            right={<div className="segmented small" role="tablist" aria-label="Chart or table">{[['chart', 'Chart'], ['table', 'Table']].map(([id, l]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{l}</button>)}</div>}>
            {view === 'chart' ? (
              <div className="card-pad"><BarChart label="Calls and connected calls per day" data={data.days} keyOf={d => d.day} labelOf={d => String(Number(d.day.slice(8)))} titleOf={d => dayLabel(d.day)}
                format={v => count(v)} series={[{ key: 'calls', label: 'Calls', color: SERIES.blue }, { key: 'connected', label: 'Connected', color: SERIES.orange }]} /></div>
            ) : (
              <div className="table-wrap flat"><table className="grid report-table static"><thead><tr><th>Day</th><th className="num">Calls</th><th className="num">Connected</th></tr></thead>
                <tbody>{[...data.days].reverse().map(d => <tr key={d.day}><td>{dayLabel(d.day)}</td><td className="num">{d.calls}</td><td className="num">{d.connected}</td></tr>)}</tbody></table></div>
            )}
          </Card>
          <Card icon="users" title="Each person" hint="Connect rate = calls that weren’t no-answer or wrong number.">
            <div className="table-wrap flat"><table className="grid report-table static">
              <thead><tr><th>Person</th><th className="num">Calls</th><th className="num">Connected</th><th className="num">Rate</th><th className="num">Talk time</th><th className="num">Avg call</th><th className="num">Per day</th><th className="num">Leads</th></tr></thead>
              <tbody>{data.people.map(p => (
                <tr key={p.id}><td><span className="person-cell"><Avatar name={p.name} size="xs" />{p.name}</span></td><td className="num">{p.calls}</td><td className="num">{p.connected}</td>
                  <td className="num">{pct(p.connectRate)}</td><td className="num">{talk(p.talkSeconds)}</td><td className="num">{p.averageSeconds === null ? '–' : talk(p.averageSeconds)}</td><td className="num">{p.perDay}</td><td className="num">{p.leads}</td></tr>
              ))}</tbody></table></div>
          </Card>
          <Card icon="clock" title="Best time to call" hint="Calls and connected calls by hour of the day. Call when people pick up.">
            <div className="card-pad"><BarChart label="Calls by hour of day" height={190} data={workHours(data.hours)} keyOf={d => String(d.hour)} labelOf={d => hourLabel(d.hour)}
              titleOf={d => `${hourLabel(d.hour)}m – ${hourLabel((d.hour + 1) % 24)}m`} format={v => count(v)}
              series={[{ key: 'calls', label: 'Calls', color: SERIES.blue }, { key: 'connected', label: 'Connected', color: SERIES.orange }]} /></div>
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- leads, stages, sources ----------
export function LeadsTab({ range, setRange, person, who }) {
  const { data, error } = useReport('leads', range, person);
  const s = data?.summary;
  const download = () => excel(fileName('leads', range, who), {
    Funnel: [...data.funnel.map(f => ({ Stage: f.name, 'Leads that got this far': f.reached, '% of leads': f.ofAll, '% of the step before': f.fromPrevious ?? '' })),
      ...data.outcomes.map(o => ({ Stage: o.name, 'Leads that got this far': o.reached, '% of leads': '', '% of the step before': 'outcome' }))],
    'Stage now': data.stages.map(x => ({ Stage: x.name, Leads: x.leads })),
    Sources: data.sources.map(x => ({ Source: x.source, Leads: x.leads, Called: x.contacted, 'Called %': x.contactRate, Won: x.converted, 'Won %': x.conversionRate, 'Deals won': x.dealsWon, 'Sales (₹)': x.revenue })),
    'Stage moves': data.moves.map(m => ({ From: m.from, To: m.to, Leads: m.leads })),
    'Lead age': data.ages.map(a => ({ Age: a.label, 'Open leads': a.leads })),
    'Never called': data.untouched.map(l => ({ Name: l.name, Phone: l.phone, Source: l.source ?? '', 'Assigned to': l.assignedName ?? '', 'Added on': l.createdAt?.slice(0, 10) })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="plus" tone="brand" value={count(s.leads)} label="New leads in this period" />
            <Tile icon="check" tone="green" value={count(s.converted)} label={`Won so far${s.leads ? ` · ${Math.round((s.converted / s.leads) * 100)}%` : ''}`} />
            <Tile icon="alert" tone="rose" value={count(s.untouched)} label="Open leads never called" />
            <Tile icon="clock" tone="amber" value={`${s.averageAgeDays} d`} label="Average age of open leads" />
          </div>
          <div className="report-two">
            <Card icon="filter" title="Funnel" hint="Of the leads that came in, how many got at least this far." pad>
              {s.leads === 0 ? <p className="hint" style={{ margin: 0 }}>No new leads in this period.</p> : (
<>
                <HBars max={Math.max(1, s.leads)} rows={data.funnel.map(f => ({ label: f.name, value: f.reached, color: f.color,
                  note: f.fromPrevious === null ? `${f.ofAll}% of leads` : `${f.fromPrevious}% of the step before` }))} />
                {data.outcomes.some(o => o.reached) && <p className="hint funnel-out">Along the way: {data.outcomes.filter(o => o.reached).map(o => `${o.name} ${o.reached}`).join(' · ')}</p>}
                </>
              )}
            </Card>
            <Card icon="list" title="Where they are now" hint="Current stage of the leads that came in." pad>
              {s.leads === 0 ? <p className="hint" style={{ margin: 0 }}>No new leads in this period.</p> : <HBars rows={data.stages.filter(x => x.leads).map(x => ({ label: x.name, value: x.leads, color: x.color }))} />}
            </Card>
          </div>
          <Card icon="globe" title="Lead sources" hint="Leads from each source in this period, how many were called and won, and the sales from them.">
            {data.sources.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>No new leads in this period.</p> : (
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>Source</th><th className="num">Leads</th><th className="num">Called</th><th className="num">Won</th><th className="num">Won %</th><th className="num">Deals</th><th className="num">Sales</th></tr></thead>
                <tbody>{data.sources.map(x => (
                  <tr key={x.source}><td>{x.source}</td><td className="num">{x.leads}</td><td className="num">{x.contacted} <span className="hint">({x.contactRate}%)</span></td><td className="num">{x.converted}</td>
                    <td className="num">{x.conversionRate}%</td><td className="num">{x.dealsWon}</td><td className="num">{money(x.revenue, true)}</td></tr>
                ))}</tbody></table></div>
            )}
          </Card>
          <div className="report-two">
            <Card icon="arrow" title="Stage to stage" hint="Leads that moved between stages in this period.">
              {data.moves.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>No stage changes recorded in this period. (History is kept from now on.)</p> : (
                <div className="table-wrap flat"><table className="grid report-table static"><thead><tr><th>From</th><th>To</th><th className="num">Leads</th></tr></thead>
                  <tbody>{data.moves.map(m => <tr key={m.from + m.to}><td>{m.from}</td><td>{m.to}</td><td className="num">{m.leads}</td></tr>)}</tbody></table></div>
              )}
            </Card>
            <Card icon="clock" title="Age of open leads" hint="Today, for all open leads (not only this period)." pad>
              <HBars rows={data.ages.map(a => ({ label: a.label, value: a.leads }))} color={SERIES.orange} />
            </Card>
          </div>
          <Card icon="alert" title="Never called" hint="Oldest open leads nobody has called yet. Tap to open.">
            {data.untouched.length === 0 ? <Empty icon="check" title="Every open lead has been called">Nice work.</Empty> : (
              <ul className="report-list">{data.untouched.map(l => (
                <li key={l.id}><Link className="grow untouched-link" href={`/?lead=${l.id}`}><strong>{l.name}</strong><small>{[l.phone, l.source, l.assignedName ?? 'Unassigned', `added ${relativeTime(l.createdAt)}`].filter(Boolean).join(' · ')}</small></Link><Icon name="arrow" size={16} /></li>
              ))}</ul>
            )}
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- deals ----------
export function PipelineTab({ range, setRange, person, who }) {
  const { data, error } = useReport('pipeline', range, person);
  const s = data?.summary;
  const download = () => excel(fileName('pipeline', range, who), {
    'Open by stage': data.byStage.map(x => ({ Stage: x.stage, 'Chance %': x.chance, Deals: x.deals, 'Value (₹)': x.value, 'Likely (₹)': Math.round(x.weighted) })),
    'Won and lost by month': data.months.map(m => ({ Month: m.month, Won: m.won, 'Won (₹)': m.wonValue, Lost: m.lost, 'Lost (₹)': m.lostValue })),
    'By person': data.people.map(p => ({ Name: p.name, Won: p.won, 'Won (₹)': p.wonValue, Lost: p.lost, 'Win rate %': p.winRate ?? '', 'Average deal (₹)': p.averageDeal ? Math.round(p.averageDeal) : '',
      'Sales cycle (days)': p.cycleDays ?? '', 'Open deals': p.openDeals, 'Open (₹)': p.openValue })),
    'Lost reasons': data.reasons.map(r => ({ Reason: r.reason, Deals: r.deals, 'Value (₹)': r.value })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="target" tone="brand" value={money(s.openValue, true)} label={`Open pipeline · ${s.openDeals} deal${s.openDeals === 1 ? '' : 's'}`} />
            <Tile icon="spark" tone="violet" value={money(s.weighted, true)} label="Likely, by stage chance" />
            <Tile icon="check" tone="green" value={money(s.wonValue, true)} label={`Won in this period · ${s.won} deal${s.won === 1 ? '' : 's'}`} />
            <Tile icon="flame" tone="amber" value={pct(s.winRate)} label={`Win rate · ${s.won} won, ${s.lost} lost`} />
            <Tile icon="star" tone="blue" value={s.averageDeal ? money(s.averageDeal, true) : '–'} label="Average deal won" />
            <Tile icon="clock" tone="rose" value={s.cycleDays === null ? '–' : `${s.cycleDays} d`} label="Sales cycle (added → won)" />
          </div>
          <div className="report-two">
            <Card icon="pipeline" title="Open deals by stage" hint="All open deals today, by value." pad>
              {s.openDeals === 0 ? <p className="hint" style={{ margin: 0 }}>No open deals.</p>
                : <HBars rows={data.byStage.map(x => ({ label: `${x.stage}${x.chance ? ` · ${x.chance}%` : ''}`, value: x.value, note: `${x.deals} deal${x.deals === 1 ? '' : 's'}` }))} format={v => money(v, true)} />}
            </Card>
            <Card icon="x" title="Why deals were lost" hint="Deals lost in this period." pad>
              {data.reasons.length === 0 ? <p className="hint" style={{ margin: 0 }}>No deals lost in this period.</p>
                : <HBars rows={data.reasons.map(r => ({ label: r.reason, value: r.deals, note: money(r.value, true) }))} color={SERIES.orange} />}
            </Card>
          </div>
          <Card icon="chart" title="Won and lost, month by month" hint={`12 months up to ${new Date(range.to + 'T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}, by value.`}>
            <div className="card-pad"><BarChart label="Value of deals won and lost by month" data={data.months} format={(v, short) => money(v, short)}
              series={[{ key: 'wonValue', label: 'Won', color: SERIES.blue }, { key: 'lostValue', label: 'Lost', color: SERIES.orange }]} /></div>
          </Card>
          <Card icon="users" title="Each person" hint="Won, lost and cycle are for this period; open deals are today.">
            <div className="table-wrap flat"><table className="grid report-table static">
              <thead><tr><th>Person</th><th className="num">Won</th><th className="num">Won ₹</th><th className="num">Lost</th><th className="num">Win rate</th><th className="num">Avg deal</th><th className="num">Cycle</th><th className="num">Open ₹</th></tr></thead>
              <tbody>{data.people.map(p => (
                <tr key={p.id}><td><span className="person-cell"><Avatar name={p.name} size="xs" />{p.name}</span></td><td className="num">{p.won}</td><td className="num">{money(p.wonValue, true)}</td><td className="num">{p.lost}</td>
                  <td className="num">{pct(p.winRate)}</td><td className="num">{p.averageDeal ? money(p.averageDeal, true) : '–'}</td><td className="num">{p.cycleDays === null ? '–' : `${p.cycleDays} d`}</td><td className="num">{money(p.openValue, true)}</td></tr>
              ))}</tbody></table></div>
          </Card>
        </div>
      )}</Loading>
    </>
  );
}

// ---------- team right now ----------
const STATE = { on_call: ['On a call', 'live'], calling: ['Calling', 'live'], recent: ['Called within the hour', 'recent'], idle: ['Not calling', 'idle'] };

export function LiveTab() {
  const user = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/api/reports/live').then(d => { setData(d); setError(''); }).catch(e => setError(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  if (error && !data) return <div className="notice danger"><Icon name="alert" /><div className="grow">{error}</div></div>;
  if (!data) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Loading…</div>;
  const s = data.summary;
  return (
    <div className="stack report">
      <div className="card card-pad report-bar"><span className="live-dot" aria-hidden="true" /><span className="grow">Live. Updates every 30 seconds{data.at ? ` · last at ${new Date(data.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}.</span>
        <button className="btn btn-sm" onClick={load}>Refresh</button></div>
      <div className="stats report-stats">
        <Tile icon="phone" tone="green" value={`${s.active} of ${s.people}`} label="Calling right now" />
        <Tile icon="target" tone="brand" value={count(s.calls)} label={`Calls today · ${s.connected} connected`} />
        <Tile icon="alert" tone="rose" value={count(s.missed)} label="Missed callbacks" />
        <Tile icon="check" tone="amber" value={count(s.lateTasks)} label="Overdue tasks" />
      </div>
      <div className="live-grid">
        {data.people.map(p => {
          const [label, tone] = STATE[p.state];
          return (
            <div key={p.id} className={'card live-card ' + tone}>
              <div className="live-top"><Avatar name={p.name} /><span className="grow"><strong>{p.name}{p.id === user.id ? ' (you)' : ''}</strong>
                <small className={'live-state ' + tone}><i />{label}{p.lastCallAt ? ` · last call ${relativeTime(p.lastCallAt)}${p.lastLead ? ` with ${p.lastLead}` : ''}` : ' · no calls yet'}</small></span></div>
              <div className="live-nums">
                <span><b>{p.calls}{p.target ? <span className="of">/{p.target}</span> : ''}</b><small>{p.target ? `calls · ${Math.round((p.calls / p.target) * 100)}% of target` : 'calls today'}</small></span>
                <span><b>{p.connected}</b><small>connected</small></span>
                <span><b>{talk(p.talkSeconds)}</b><small>talk time</small></span>
              </div>
              <div className="live-flags">
                {p.missed > 0 && <span className="flag bad"><Icon name="alert" size={12} />{p.missed} missed callback{p.missed === 1 ? '' : 's'}</span>}
                {p.lateTasks > 0 && <span className="flag bad"><Icon name="check" size={12} />{p.lateTasks} overdue task{p.lateTasks === 1 ? '' : 's'}</span>}
                {p.dueLater > 0 && <span className="flag"><Icon name="clock" size={12} />{p.dueLater} more due today</span>}
                {p.untouched > 0 && <span className="flag"><Icon name="phone" size={12} />{p.untouched} never called</span>}
                {!p.missed && !p.lateTasks && !p.dueLater && !p.untouched && <span className="flag ok"><Icon name="check" size={12} />All caught up</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- projects and channel partners (real estate) ----------
export function ProjectsTab({ range, setRange, person, who }) {
  const { data, error } = useReport('projects', range, person);
  const s = data?.summary;
  const download = () => excel(fileName('projects', range, who), {
    Projects: data.projects.map(p => ({ Project: p.name, 'New leads': p.leads, 'Site visits': p.visits, 'Visits done': p.visitsDone, Bookings: p.bookings, 'Booked (₹)': p.value,
      'Units available': p.units.available ?? 0, 'On hold': p.units.hold ?? 0, 'Booked units': p.units.booked ?? 0, Sold: p.units.sold ?? 0 })),
    'Channel partners': data.partners.map(p => ({ Partner: p.name, Firm: p.firm, 'New leads': p.leads, 'Visits done': p.visitsDone, Bookings: p.bookings, 'Booked (₹)': p.value, 'Commission (₹)': p.commission })),
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} onExcel={download} busy={!data} />
      <Loading data={data} error={error}>{data && (
        <div className="stack report">
          <div className="stats report-stats">
            <Tile icon="users" tone="brand" value={count(s.leads)} label="New leads for a project" />
            <Tile icon="calendar" tone="violet" value={count(s.visitsDone)} label={`Site visits done · ${count(s.visits)} booked`} />
            <Tile icon="check" tone="green" value={count(s.bookings)} label={`Bookings · ${money(s.value, true)}`} />
            <Tile icon="flame" tone="amber" value={s.visitsDone ? pct(Math.round((s.bookings / s.visitsDone) * 100)) : '–'} label="Visits that turned into bookings" />
            <Tile icon="building" tone="blue" value={count(s.available)} label="Units available today" />
          </div>
          {data.projects.length === 0 ? <div className="card"><Empty icon="building" title="No projects yet">Add projects in <Link href="/inventory">Inventory</Link> and tag leads with the project they want.</Empty></div> : <>
            <Card icon="chart" title="Bookings by project" hint="Value booked in this period." pad>
              <HBars rows={data.projects.map(p => ({ label: p.name, value: p.value, note: `${p.bookings} booking${p.bookings === 1 ? '' : 's'}` }))} format={v => money(v, true)} />
            </Card>
            <Card icon="building" title="Each project" hint="Leads, visits and bookings are for this period; units are as of today.">
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>Project</th><th className="num">Leads</th><th className="num">Visits</th><th className="num">Done</th><th className="num">Bookings</th><th className="num">Booked ₹</th><th className="num">Available</th><th className="num">Hold</th><th className="num">Booked</th><th className="num">Sold</th></tr></thead>
                <tbody>{data.projects.map(p => (
                  <tr key={p.id}><td>{p.name}</td><td className="num">{p.leads}</td><td className="num">{p.visits}</td><td className="num">{p.visitsDone}</td><td className="num">{p.bookings}</td><td className="num">{money(p.value, true)}</td>
                    <td className="num">{p.units.available ?? 0}</td><td className="num">{p.units.hold ?? 0}</td><td className="num">{p.units.booked ?? 0}</td><td className="num">{p.units.sold ?? 0}</td></tr>
                ))}</tbody></table></div>
            </Card>
          </>}
          <Card icon="briefcase" title="Channel partners" hint="Partners with leads, visits or bookings in this period.">
            {data.partners.length === 0 ? <p className="hint card-pad" style={{ margin: 0 }}>No partner activity in this period.</p> : (
              <div className="table-wrap flat"><table className="grid report-table static">
                <thead><tr><th>Partner</th><th className="num">Leads</th><th className="num">Visits done</th><th className="num">Bookings</th><th className="num">Booked ₹</th><th className="num">Commission</th></tr></thead>
                <tbody>{data.partners.map(p => <tr key={p.id}><td>{p.name}{p.firm ? <small className="hint"> · {p.firm}</small> : null}</td><td className="num">{p.leads}</td><td className="num">{p.visitsDone}</td><td className="num">{p.bookings}</td><td className="num">{money(p.value, true)}</td><td className="num">{money(p.commission, true)}</td></tr>)}</tbody>
              </table></div>
            )}
          </Card>
        </div>
      )}</Loading>
    </>
  );
}
