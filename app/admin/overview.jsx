'use client';
import { useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { BarChart, Donut, LineChart, SERIES } from '../components/charts';
import { Change, Kpi, Panel } from '../components/stat-cards';
import { excel } from '../(app)/reports/tabs';
import { Card, CompanyLink, Head, Loaded, Reach, Seen, StateBadge, dayShort, endsText, industryLabel, n, people, rs, useLoad } from './parts';

const PERIODS = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last year' };
const at = (day, options) => new Date(day + 'T00:00').toLocaleDateString('en-IN', options);

export default function Overview() {
  const [days, setDays] = useState(30);
  const from = useLoad('/api/admin/overview?days=' + days);
  return (
    <>
      <Head eyebrow="Admin panel" title={<>All of <em>TAG CRM</em></>}
        right={<><select className="select" value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Period of the graphs">{Object.entries(PERIODS).map(([d, text]) => <option key={d} value={d}>{text}</option>)}</select></>}>
        Every company, person and payment in one place.
      </Head>
      <Loaded from={from}>{d => <Board d={d} />}</Loaded>
    </>
  );
}

function Tile({ href, ...props }) { return <Link className="adm-tile" href={href}><Kpi {...props} /></Link>; }

function Board({ d }) {
  const { now, period, before, trend } = d, one = d.days === 1;
  const span = one ? 'today' : `in the ${PERIODS[d.days].toLowerCase()}`;
  const state = label => d.plans.find(p => p.label === label)?.value ?? 0;
  const running = d.plans.filter(p => !['Free trial', 'Ended', 'Not started', 'Blocked'].includes(p.label)).reduce((a, p) => a + p.value, 0);
  const labelOf = x => (d.step === 'month' ? at(x.day, { month: 'short' }) : at(x.day, { day: 'numeric', month: 'short' }));
  const titleOf = x => (d.step === 'month' ? at(x.day, { month: 'long', year: 'numeric' }) : (d.step === 'week' ? 'Week of ' : '') + at(x.day, { weekday: d.step === 'day' ? 'short' : undefined, day: 'numeric', month: 'short' }));
  const chart = { data: trend, labelOf, titleOf, keyOf: x => x.day };
  const each = d.step === 'day' ? 'Each point is a day.' : `Each point is a ${d.step}.`;
  const table = (head, keys, format = n) => ({ head: ['Date', ...head], rows: [...trend].reverse().map(x => [titleOf(x), ...keys.map(k => format(x[k]))]) });
  return (
    <>
      <div className="kpis">
        <Tile href="/admin/contacts" icon="users" tone="brand" value={n(now.logins)} label="People in total"><span className="growth">{n(now.people)} can sign in today</span></Tile>
        <Tile href="/admin/active" icon="check" tone="green" value={n(now.today)} label="Active today"><span className="growth">{now.online ? <span className="adm-online">{n(now.online)} online now</span> : 'Nobody online right now'} · {n(now.yesterday)} yesterday</span></Tile>
        <Tile href="/admin/active?show=away" icon="clock" tone="amber" value={n(now.notToday)} label="Not active today"><span className="growth">{now.people ? Math.round((now.notToday / now.people) * 100) : 0}% of everyone who can sign in</span></Tile>
        <Tile href="/admin/companies" icon="building" tone="blue" value={n(now.companies)} label="Companies"><span className="growth">{n(running)} on a plan · {n(state('Free trial'))} on trial · {n(state('Ended'))} ended</span></Tile>
        <Tile href="/admin/payments" icon="card" tone="green" value={rs(now.money)} label="Money received in total"><span className="growth">{rs(period.money)} {span}</span></Tile>
        <Tile href="/admin/enquiries" icon="chat" tone="violet" value={n(now.newEnquiries)} label="Enquiries to answer"><span className="growth">{n(period.enquiries)} came {span}</span></Tile>
        <Tile href="/admin/usage" icon="phone" tone="brand" value={n(now.callsToday)} label="Calls today"><span className="growth">{n(now.calls)} in total</span></Tile>
        <Tile href="/admin/usage" icon="table" tone="blue" value={n(now.leadsToday)} label="Leads added today"><span className="growth">{n(now.leads)} in total</span></Tile>
      </div>

      <div className="an-grid">
        <Panel wide icon="chart" title={`People active, ${PERIODS[d.days].toLowerCase()}`} hint={`${each} Someone counts once, however often they come back.`} table={table(['People active', 'New people'], ['active', 'people'])}>
          <LineChart {...chart} format={n} label="People active over time" series={[{ key: 'active', label: 'People active', color: SERIES.blue }, { key: 'people', label: 'New people', color: SERIES.orange }]} />
        </Panel>
      </div>

      <div className="an-grid adm-lists">
        <Todo icon="clock" title="Trials and plans ending" hint="Call them before they stop." empty="Nobody’s trial or plan ends in the next 3 days." rows={d.ending} more="/admin/companies?sort=ends"
          line={c => <><CompanyLink id={c.id} name={c.name}>{endsText(c.ends, c.state)} · {c.owner}</CompanyLink><StateBadge state={c.state} plan={c.plan} /><Reach name={c.owner} phone={c.phone} email={c.email} /></>} />
        <Todo icon="info" title="Gone quiet" hint="They can use it, but nobody there has for 5 days." empty="Every company with a plan or trial was here in the last 5 days." rows={d.quiet} more="/admin/companies?show=quiet"
          line={c => <><CompanyLink id={c.id} name={c.name}>Last here: <Seen at={c.lastActive} /> · {c.owner}</CompanyLink><StateBadge state={c.state} plan={c.plan} /><Reach name={c.owner} phone={c.phone} email={c.email} /></>} />
        <Todo icon="chat" title="New enquiries" hint="From the website and the CRM." empty="No new enquiries. Well done." rows={d.enquiries} more="/admin/enquiries"
          line={e => <><span className="adm-co"><strong>{e.name}</strong><small>{[e.service, e.company, dayShort(e.createdAt)].filter(Boolean).join(' · ')}</small></span><Reach name={e.name} phone={e.phone} email={e.email} /></>} />
        <Todo icon="users" title="Just joined" hint="The newest people on TAG CRM." empty="Nobody has joined yet." rows={d.joined} more="/admin/contacts"
          line={p => <><Link className="adm-co" href={`/admin/contacts/${p.id}`}><strong>{p.name}</strong><small>{p.company} · {industryLabel(p.industry)} · {dayShort(p.joined)}</small></Link><Reach name={p.name} phone={p.phone} email={p.email} /></>} />
      </div>

      <div className="an-grid">
        <Panel icon="users" title="New sign-ups" hint={`${people(period.people)} and ${n(period.companies)} ${period.companies === 1 ? 'company' : 'companies'} joined ${span}.`} tools={!one && <p className="adm-vs">People: <Change now={period.people} then={before.people} /></p>} table={table(['People', 'Companies'], ['people', 'companies'])}>
          <BarChart {...chart} least={4} format={n} label="New people and companies over time" series={[{ key: 'people', label: 'People', color: SERIES.blue }, { key: 'companies', label: 'Companies', color: SERIES.orange }]} />
        </Panel>
        <Panel icon="tag" title="Companies by plan" hint="How every company stands today." empty={!d.plans.length && 'No companies yet.'} table={{ head: ['Plan', 'Companies'], rows: [...d.plans].sort((a, b) => b.value - a.value).map(p => [p.label, n(p.value)]) }}>
          <Donut rows={d.plans} format={n} centre="companies" label="Companies by plan" />
        </Panel>
        <Panel icon="phone" title="Calls and leads" hint={`${n(period.calls)} calls and ${n(period.leads)} new leads ${span}, from all companies.`} tools={!one && <p className="adm-vs">Calls: <Change now={period.calls} then={before.calls} /></p>} table={table(['Calls', 'New leads'], ['calls', 'leads'])}>
          <LineChart {...chart} format={n} label="Calls and new leads over time" series={[{ key: 'calls', label: 'Calls', color: SERIES.blue }, { key: 'leads', label: 'New leads', color: SERIES.teal }]} />
        </Panel>
        <Panel icon="card" title="Money received" hint={`${rs(period.money)} ${span}.`} tools={!one && <p className="adm-vs"><Change now={period.money} then={before.money} /></p>} empty={!period.money && `No payments ${span}.`} table={table(['Received'], ['money'], v => rs(v))}>
          <BarChart {...chart} format={rs} label="Money received over time" series={[{ key: 'money', label: 'Received', color: SERIES.blue }]} />
        </Panel>
        <Panel wide icon="spark" title="How TAG CRM has grown" hint="Everyone who has ever joined and is still here." table={table(['People in total'], ['total'])}>
          <LineChart {...chart} format={n} label="People in total over time" series={[{ key: 'total', label: 'People in total', color: SERIES.blue }]} />
        </Panel>
      </div>
      <p className="adm-foot"><button className="btn btn-sm" onClick={() => excel(`tag-crm-overview-${d.to}.xlsx`, sheets(d))}><Icon name="download" />Excel of these numbers</button><span className="hint">Days and times are India’s. Test payments are never counted.</span></p>
    </>
  );
}

function Todo({ icon, title, hint, empty, rows, line, more }) {
  return (
    <Card icon={icon} title={title} hint={hint} right={rows.length > 0 && <Link className="btn btn-sm btn-ghost" href={more}>See all</Link>}>
      {rows.length ? <ul className="adm-rows">{rows.map(r => <li key={r.id}>{line(r)}</li>)}</ul> : <p className="hint adm-none">{empty}</p>}
    </Card>
  );
}

const sheets = d => ({
  Totals: [['People in total', d.now.logins], ['Active today', d.now.today], ['Not active today', d.now.notToday], ['Companies', d.now.companies], ['Money received', d.now.money], ['Calls', d.now.calls], ['Leads', d.now.leads]].map(([name, value]) => ({ '': name, Now: value })),
  'Over time': d.trend.map(x => ({ From: x.day, 'People active': x.active, 'New people': x.people, 'New companies': x.companies, Calls: x.calls, 'New leads': x.leads, 'Money received': x.money, 'People in total': x.total })),
  Plans: d.plans.map(p => ({ Plan: p.label, Companies: p.value })),
});
