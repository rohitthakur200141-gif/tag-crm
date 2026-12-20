'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Empty, api, leadsOthers, useSession } from '../../components/ui';
import { BarChart, Donut, Heatmap, LineChart, SERIES, Spark } from '../../components/charts';
import { HBars, PRESETS, RangeBar, excel } from '../reports/tabs';
import { money } from '@/lib/deals';

// The whole business on one page: totals against the period before, what stands out, and a chart for each question an
// owner asks. Every chart can be switched to a table. Numbers come from the same queries as Reports (lib/business.js).
const count = v => Math.round(Number(v ?? 0)).toLocaleString('en-IN');
const rupee = (v, short) => money(v ?? 0, short ?? true);
const pct = v => (v === null || v === undefined ? '–' : v + '%');
const dateOf = key => new Date(key + 'T00:00');
const dayShort = d => dateOf(d.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const monthOf = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

// Change against the period before. A % means nothing from zero or from a loss, so then it's left out.
function Change({ now, then, points = false }) {
  if (now === null || then === null || (!points && !(then > 0))) return <span className="growth">No earlier figure</span>;
  const v = points ? now - then : Math.round(((now - then) / then) * 100);
  return <span className={'growth ' + (v === 0 ? '' : v > 0 ? 'up' : 'down')}>{v === 0 ? '±' : v > 0 ? '▲' : '▼'} {Math.abs(v)}{points ? ' points' : '%'}<span className="vs"> vs before</span></span>;
}

function Kpi({ icon, tone, value, label, children, spark, bad }) {
  return (
    <div className="card kpi">
      <div className="kpi-top"><span className={'ico ico-' + tone}><Icon name={icon} /></span><small>{label}</small></div>
      <b className={bad ? 'loss' : ''}>{value}</b>
      {children}
      {spark && <Spark values={spark} />}
    </div>
  );
}

// A chart card with its table view. table: { head: [...], rows: [[...]] }. empty: what to say when there's nothing to draw.
function Panel({ icon, title, hint, table, empty, wide, children, tools }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={'card an-panel' + (wide ? ' wide' : '')}>
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>
        {!empty && <button className="btn btn-sm btn-ghost" aria-pressed={asTable} onClick={() => setAsTable(x => !x)}><Icon name={asTable ? 'chart' : 'table'} />{asTable ? 'Chart' : 'Table'}</button>}</div>
      <div className="card-pad">
        {empty ? <p className="hint an-none">{empty}</p> : asTable ? (
          <div className="table-wrap"><table className="grid"><thead><tr>{table.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table></div>
        ) : <>{tools}{children}</>}
      </div>
    </section>
  );
}

function Pick({ value, onChange, options, label }) {
  return <div className="segmented small an-pick" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{text}</button>)}</div>;
}

export default function Analytics() {
  const user = useSession();
  const boss = leadsOthers(user);
  const [person, setPerson] = useState('all');
  const [team, setTeam] = useState([]);
  const [range, setRange] = useState(() => { const p = PRESETS[2]; const [from, to] = p[2](); return { preset: p[0], from, to }; });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (boss) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [boss]);
  const who = boss ? person : user.id;
  useEffect(() => {
    let live = true;
    setLoading(true); setError('');
    api(`/api/analytics?from=${range.from}&to=${range.to}&person=${who}`).then(d => live && setData(d)).catch(e => live && setError(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [range.from, range.to, who]);

  const save = () => excel(`analytics-${range.from}-to-${range.to}.xlsx`, sheets(data));
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Sales</div>
          <h1>Business <em>analytics</em></h1>
          <p>{boss ? 'Leads, calls, sales and money in one place, and what to do about them.' : 'Your own numbers in one place. Only you and your admins can see them.'}</p>
        </div>
        {boss && team.length > 1 && (
          <div className="row-gap report-actions">
            <select className="select" value={person} onChange={e => setPerson(e.target.value)} aria-label="Whose numbers">
              <option value="all">Whole team</option>
              {team.map(t => <option key={t.id} value={t.id}>{t.name}{t.id === user.id ? ' (you)' : ''}</option>)}
            </select>
          </div>
        )}
      </div>
      <RangeBar range={range} setRange={setRange} onExcel={save} busy={!data || loading} />
      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{error}</div></div>}
      {!data ? !error && <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Adding up your numbers…</div>
        : <div className={loading ? 'an-loading' : ''} aria-busy={loading}><Board d={data} /></div>}
    </>
  );
}

function Board({ d }) {
  const { totals: t, previous: p } = d;
  const [heatBy, setHeatBy] = useState('rate');
  const [teamBy, setTeamBy] = useState('sales');
  const quiet = !t.leads && !t.calls && !t.won && !d.pipeline.openDeals && d.months.every(m => !m.sales && !m.costs);
  if (quiet) return <div className="card"><Empty icon="chart" title="Nothing to chart yet">Add leads, make calls and record deals, and your charts fill in by themselves. <Link href="/import">Import leads</Link></Empty></div>;

  const per = { day: 'day', week: 'week', month: 'month' }[d.step];
  const trendTitle = x => (d.step === 'month' ? dateOf(x.day).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : `${d.step === 'week' ? 'Week of ' : ''}${dateOf(x.day).toLocaleDateString(undefined, { weekday: d.step === 'day' ? 'short' : undefined, day: 'numeric', month: 'short' })}`);
  const trendLabel = x => (d.step === 'month' ? dateOf(x.day).toLocaleDateString(undefined, { month: 'short' }) : dayShort(x));
  const most = Math.max(1, ...d.heat.map(h => h.calls));
  const people = d.people.filter(x => x.calls || x.won || x.sales);
  const metric = { sales: ['Sales', rupee], won: ['Deals won', count], calls: ['Calls', count], connectRate: ['Connect rate', pct] }[teamBy];
  const reach = d.target.amount ? Math.round((d.target.reached / d.target.amount) * 100) : null;
  const top = d.funnel[0]?.reached || 0;

  return (
    <>
      <div className="kpis">
        <Kpi icon="users" tone="brand" value={count(t.leads)} label="New leads" spark={d.trend.map(x => x.leads)}><Change now={t.leads} then={p.leads} /></Kpi>
        <Kpi icon="phone" tone="blue" value={count(t.calls)} label="Calls made" spark={d.trend.map(x => x.calls)}><Change now={t.calls} then={p.calls} /></Kpi>
        <Kpi icon="check" tone="violet" value={pct(t.connectRate)} label="Calls that connected"><Change now={t.connectRate} then={p.connectRate} points /></Kpi>
        <Kpi icon="pipeline" tone="green" value={count(t.won)} label={`Deals won${t.winRate === null ? '' : ` · ${t.winRate}% win rate`}`}><Change now={t.won} then={p.won} /></Kpi>
        <Kpi icon="chart" tone="brand" value={rupee(t.sales)} label="Sales"><Change now={t.sales} then={p.sales} /></Kpi>
        <Kpi icon="card" tone="green" value={rupee(t.collected)} label="Money received"><Change now={t.collected} then={p.collected} /></Kpi>
        <Kpi icon="briefcase" tone={t.profit < 0 ? 'rose' : 'blue'} bad={t.profit < 0} value={(t.profit < 0 ? '−' : '') + rupee(Math.abs(t.profit))} label={t.profit < 0 ? 'Loss after costs' : 'Profit after costs'}><Change now={t.profit} then={p.profit} /></Kpi>
        <Kpi icon="target" tone="amber" value={reach === null ? 'Not set' : reach + '%'} label={`Target, ${monthOf(d.target.month)}`}>
          {reach === null ? <Link className="growth" href="/deals?view=forecast">Set targets in Deals → Forecast</Link>
            : <><span className="an-meter"><i style={{ width: Math.min(100, reach) + '%' }} /></span><span className="growth">{rupee(d.target.reached)} of {rupee(d.target.amount)}</span></>}
        </Kpi>
      </div>

      {d.findings.length > 0 && (
        <section className="card an-finds">
          <div className="card-head"><div className="head-ico"><Icon name="spark" /></div><div className="grow"><h2>What stands out</h2><span className="hint">Worked out from your own numbers.</span></div></div>
          <ul>{d.findings.map(f => (
            <li key={f.title} className={f.tone}><span className="an-dot"><Icon name={f.icon} size={16} /></span><span className="grow"><strong>{f.title}</strong><small>{f.text}</small></span>{f.href && <Link className="btn btn-sm" href={f.href}>Open</Link>}</li>
          ))}</ul>
        </section>
      )}

      <div className="an-grid">
        <Panel wide icon="chart" title="Leads and calls" hint={`Each point is a ${per}.`} empty={!t.leads && !t.calls && 'No leads or calls in this period.'}
          table={{ head: ['From', 'Calls', 'Connected', 'New leads'], rows: d.trend.map(x => [trendTitle(x), count(x.calls), count(x.connected), count(x.leads)]) }}>
          <LineChart data={d.trend} format={count} labelOf={trendLabel} titleOf={trendTitle} label="Calls, connected calls and new leads over time"
            series={[{ key: 'calls', label: 'Calls', color: SERIES.blue }, { key: 'connected', label: 'Connected', color: SERIES.orange }, { key: 'leads', label: 'New leads', color: SERIES.teal }]} />
        </Panel>

        <Panel icon="briefcase" title="Sales and costs" hint="Last 12 months. Sales count when a deal is won." empty={d.months.every(m => !m.sales && !m.costs) && 'No sales or costs in the last 12 months.'}
          table={{ head: ['Month', 'Sales', 'Costs', 'Profit'], rows: d.months.map(m => [monthOf(m.month), rupee(m.sales, false), rupee(m.costs, false), (m.profit < 0 ? '−' : '') + rupee(Math.abs(m.profit), false)]) }}>
          <BarChart data={d.months} format={rupee} label="Sales and costs by month" series={[{ key: 'sales', label: 'Sales', color: SERIES.blue }, { key: 'costs', label: 'Costs', color: SERIES.orange }]} />
        </Panel>

        <Panel icon="card" title="Money in and money due" hint="Received each month, and instalments still owed by due date." empty={d.cash.every(m => !m.collected && !m.due) && 'No payments or instalments yet. Add them on a deal’s Payments tab.'}
          table={{ head: ['Month', 'Received', 'Still owed'], rows: d.cash.map(m => [monthOf(m.month), rupee(m.collected, false), rupee(m.due, false)]) }}>
          <BarChart data={d.cash} format={rupee} label="Money received and still owed by month" selected={d.cash[5]?.month} series={[{ key: 'collected', label: 'Received', color: SERIES.blue }, { key: 'due', label: 'Still owed', color: SERIES.orange }]} />
        </Panel>

        <Panel icon="filter" title="From lead to sale" hint="How far this period’s new leads have got." empty={!top && 'No new leads in this period.'}
          table={{ head: ['Stage', 'Leads', 'Of all', 'Of the step before'], rows: d.funnel.map(s => [s.name, count(s.reached), s.ofAll + '%', pct(s.fromPrevious)]) }}>
          <ol className="funnel-bars">{d.funnel.map((s, i) => (
            <li key={s.name}><span className="fb-label">{s.name}</span><span className="fb-track"><i style={{ width: Math.max(s.reached ? 3 : 0, (s.reached / top) * 100) + '%' }} /></span>
              <b>{count(s.reached)}</b><small>{i ? `${pct(s.fromPrevious)} of the step before` : 'all new leads'}</small></li>
          ))}</ol>
        </Panel>

        <Panel icon="bolt" title="Where leads come from" hint="Share of this period’s new leads." empty={!d.sources.length && 'No new leads in this period.'}
          table={{ head: ['Source', 'Leads', 'Called', 'Won', 'Win rate', 'Sales'], rows: d.sources.map(s => [s.source, count(s.leads), s.contactRate + '%', count(s.converted), s.conversionRate + '%', rupee(s.revenue)]) }}>
          <Donut rows={d.sources.map(s => ({ label: s.source, value: s.leads }))} format={count} centre="leads" label="Leads by source" />
        </Panel>

        <Panel wide icon="clock" title="Best time to call" hint={heatBy === 'rate' ? 'Darker means more calls connected. Hours with fewer than 3 calls are left blank.' : 'Darker means more calls were made.'} empty={!d.heat.length && 'No calls in this period.'}
          tools={<Pick label="Show" value={heatBy} onChange={setHeatBy} options={[['rate', 'Connect rate'], ['calls', 'Number of calls']]} />}
          table={{ head: ['Day and hour', 'Calls', 'Connected', 'Connect rate'], rows: [...d.heat].sort((a, b) => a.day - b.day || a.hour - b.hour).map(h => [`${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][h.day - 1]} ${h.hour % 12 || 12} ${h.hour < 12 ? 'AM' : 'PM'}`, count(h.calls), count(h.connected), Math.round((h.connected / h.calls) * 100) + '%']) }}>
          <Heatmap cells={d.heat} label="Calls by weekday and hour" low={heatBy === 'rate' ? '0%' : 'Few'} high={heatBy === 'rate' ? '100%' : 'Many'}
            value={h => (heatBy === 'rate' ? (h.calls < 3 ? null : h.connected / h.calls) : h.calls / most)} text={h => `${h.calls} call${h.calls === 1 ? '' : 's'}, ${Math.round((h.connected / h.calls) * 100)}% connected`} />
        </Panel>

        <Panel icon="pipeline" title="Open deals by stage" hint={`${count(d.pipeline.openDeals)} open, worth ${rupee(d.pipeline.openValue)}. Likely to close: ${rupee(d.pipeline.weighted)}.`} empty={!d.pipeline.openDeals && 'No open deals.'}
          table={{ head: ['Stage', 'Deals', 'Value', 'Chance'], rows: d.pipeline.stages.map(s => [s.stage, count(s.deals), rupee(s.value), s.chance + '%']) }}>
          <HBars rows={d.pipeline.stages.map(s => ({ label: s.stage, value: s.value, note: `${s.deals} deal${s.deals === 1 ? '' : 's'}` }))} format={rupee} />
        </Panel>

        <Panel icon="target" title="Deals won and lost" hint="Last 12 months." empty={d.months.every(m => !m.won && !m.lost) && 'No deals closed in the last 12 months.'}
          table={{ head: ['Month', 'Won', 'Lost'], rows: d.months.map(m => [monthOf(m.month), count(m.won), count(m.lost)]) }}>
          <BarChart data={d.months} format={count} label="Deals won and lost by month" series={[{ key: 'won', label: 'Won', color: SERIES.blue }, { key: 'lost', label: 'Lost', color: SERIES.orange }]} />
        </Panel>

        {d.people.length > 1 && (
          <Panel icon="users" title="Team comparison" hint="In this period." empty={!people.length && 'No activity from the team in this period.'}
            tools={<Pick label="Compare by" value={teamBy} onChange={setTeamBy} options={[['sales', 'Sales'], ['won', 'Won'], ['calls', 'Calls'], ['connectRate', 'Connect rate']]} />}
            table={{ head: ['Person', 'Calls', 'Connect rate', 'Deals won', 'Win rate', 'Sales'], rows: d.people.map(x => [x.name, count(x.calls), pct(x.connectRate), count(x.won), pct(x.winRate), rupee(x.sales)]) }}>
            <HBars rows={[...people].sort((a, b) => (b[teamBy] ?? -1) - (a[teamBy] ?? -1)).slice(0, 12).map(x => ({ label: x.name, value: x[teamBy] ?? 0 }))} format={metric[1]} max={teamBy === 'connectRate' ? 100 : undefined} />
          </Panel>
        )}

        <Panel icon="info" title="Why deals are lost" hint="In this period." empty={!d.reasons.length && 'No deals lost in this period.'}
          table={{ head: ['Reason', 'Deals', 'Value'], rows: d.reasons.map(r => [r.reason, count(r.deals), rupee(r.value)]) }}>
          <HBars rows={d.reasons.slice(0, 8).map(r => ({ label: r.reason, value: r.deals, note: rupee(r.value) }))} color={SERIES.orange} />
        </Panel>

        <Panel icon="clock" title="How old your open leads are" hint="Today. Older leads are harder to win." empty={d.ages.every(a => !a.leads) && 'No open leads.'}
          table={{ head: ['Age', 'Leads'], rows: d.ages.map(a => [a.label, count(a.leads)]) }}>
          <HBars rows={d.ages.map(a => ({ label: a.label, value: a.leads }))} color={SERIES.teal} />
        </Panel>
      </div>
    </>
  );
}

const sheets = d => ({
  Totals: [['New leads', 'leads'], ['Calls', 'calls'], ['Connected', 'connected'], ['Connect rate %', 'connectRate'], ['Deals won', 'won'], ['Deals lost', 'lost'], ['Win rate %', 'winRate'], ['Sales', 'sales'], ['Money received', 'collected'], ['Profit', 'profit']]
    .map(([label, k]) => ({ '': label, 'This period': d.totals[k], 'Period before': d.previous[k] })),
  'Leads and calls': d.trend.map(x => ({ From: x.day, Calls: x.calls, Connected: x.connected, 'New leads': x.leads })),
  'Sales by month': d.months.map(m => ({ Month: m.month, Sales: m.sales, Costs: m.costs, Profit: m.profit, Won: m.won, Lost: m.lost })),
  'Money by month': d.cash.map(m => ({ Month: m.month, Received: m.collected, 'Still owed': m.due })),
  Funnel: d.funnel.map(s => ({ Stage: s.name, Leads: s.reached, 'Of all %': s.ofAll })),
  Sources: d.sources.map(s => ({ Source: s.source, Leads: s.leads, 'Called %': s.contactRate, Won: s.converted, 'Win rate %': s.conversionRate, Sales: s.revenue })),
  'Call times': d.heat.map(h => ({ 'Day (1 = Monday)': h.day, Hour: h.hour, Calls: h.calls, Connected: h.connected })),
  Pipeline: d.pipeline.stages.map(s => ({ Stage: s.stage, Deals: s.deals, Value: s.value, 'Chance %': s.chance })),
  Team: d.people.map(x => ({ Person: x.name, Calls: x.calls, 'Connect rate %': x.connectRate, Won: x.won, Sales: x.sales })),
  'Lost reasons': d.reasons.map(r => ({ Reason: r.reason, Deals: r.deals, Value: r.value })),
});
