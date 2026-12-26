'use client';
import Icon from '../../components/icons';
import { Donut, Heatmap } from '../../components/charts';
import { Kpi, Panel } from '../../components/stat-cards';
import { HBars, excel } from '../../(app)/reports/tabs';
import { langInfo } from '@/lib/i18n/languages';
import { SOURCE_KINDS } from '@/lib/sources';
import { Card, CompanyLink, Head, List, Loaded, industryLabel, n, people, todayKey, useLoad } from '../parts';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hour = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const share = (part, all) => (all ? Math.round((part / all) * 100) : 0) + '%';

// Which parts of the CRM customers use, when, and on what. Good for deciding what to teach or build next.
export default function Usage() {
  const from = useLoad('/api/admin/usage');
  return (
    <>
      <Head eyebrow="The CRM" title={<>What they <em>use</em></>} right={from.data && <button className="btn" onClick={() => excel(`tag-crm-usage-${todayKey()}.xlsx`, sheets(from.data))}><Icon name="download" />Excel</button>}>
        Which parts of TAG CRM your customers use, when, and on which devices.
      </Head>
      <Loaded from={from}>{d => <Board d={d} />}</Loaded>
    </>
  );
}

function Board({ d }) {
  const most = Math.max(1, ...d.heat.map(h => h.people));
  const bars = (icon, title, hint, rows, head, of) => (
    <Panel icon={icon} title={title} hint={hint} empty={!rows.length && 'Nothing yet.'} table={{ head: [head, of === 'companies' ? 'Companies' : 'People', 'Share'], rows: rows.map(r => [r.label, n(r.value), share(r.value, d[of])]) }}>
      <HBars rows={rows} max={d[of]} format={v => `${n(v)} · ${share(v, d[of])}`} />
    </Panel>
  );
  return (
    <>
      <div className="kpis">
        <Kpi icon="mail" tone="green" value={share(d.signIn.verified, d.people)} label="Confirmed their email"><span className="growth">{n(d.signIn.verified)} of {people(d.people)}</span></Kpi>
        <Kpi icon="finger" tone="brand" value={share(d.signIn.google, d.people)} label="Use “Continue with Google”"><span className="growth">{n(d.signIn.google)} of {people(d.people)}</span></Kpi>
        <Kpi icon="shield" tone="violet" value={share(d.signIn.twoFactor, d.people)} label="Two-step sign-in is on"><span className="growth">{n(d.signIn.twoFactor)} of {people(d.people)}</span></Kpi>
        <Kpi icon="mobile" tone="blue" value={share(d.signIn.phone, d.people)} label="Gave a mobile number"><span className="growth">{n(d.signIn.phone)} of {people(d.people)}</span></Kpi>
      </div>
      <div className="an-grid">
        {bars('spark', 'Parts of the CRM', `How many of the ${n(d.companies)} companies have used each part at least once.`, d.parts, 'Part', 'companies')}
        <div className="adm-stack">
          {bars('building', 'Kinds of business', 'Chosen when they join.', d.industries.map(i => ({ label: industryLabel(i.industry), value: i.n })), 'Business', 'companies')}
          {bars('globe', 'Languages', 'The language each person chose.', d.languages.map(l => ({ label: langInfo(l.language).name, value: l.n })), 'Language', 'people')}
        </div>
        <Panel wide icon="clock" title="Busy hours" hint="When people use TAG CRM, over the last 30 days. Darker is busier." empty={!d.heat.length && 'Nobody has used it in the last 30 days.'}
          table={{ head: ['When', 'Visits'], rows: [...d.heat].sort((a, b) => b.people - a.people).slice(0, 30).map(h => [`${DAYS[h.day - 1]}, ${hour(h.hour)}`, n(h.people)]) }}>
          <Heatmap cells={d.heat} value={c => c.people / most} text={c => `${n(c.people)} ${c.people === 1 ? 'visit' : 'visits'}`} none="nobody" label="When people use TAG CRM, by weekday and hour" low="Quiet" high="Busy" />
        </Panel>
        <Panel icon="mobile" title="Phones and computers" hint={`${n(d.phones)} phones and ${n(d.computers)} computers in use.`} empty={!d.devices.length && 'No devices yet.'} table={{ head: ['Device', 'Number'], rows: d.devices.map(x => [x.label, n(x.value)]) }}>
          <Donut rows={d.devices} format={n} centre="devices" label="Phones and computers people use" />
        </Panel>
        <Panel icon="plug" title="Where their leads come from" hint="Lead sources your customers connected." empty={!d.sources.length && 'Nobody has connected a lead source yet.'} table={{ head: ['Source', 'Companies', 'Leads received'], rows: d.sources.map(s => [SOURCE_KINDS[s.kind]?.label ?? s.kind, n(s.companies), n(s.leads)]) }}>
          <HBars rows={d.sources.map(s => ({ label: SOURCE_KINDS[s.kind]?.label ?? s.kind, value: s.companies, note: `${n(s.leads)} leads` }))} max={d.companies} />
        </Panel>
      </div>
      <Card icon="star" title="Busiest companies" hint="The last 30 days.">
        <List rows={d.top} empty="Nobody has used it in the last 30 days." cols={[
          { head: 'Company', main: true, cell: c => <CompanyLink id={c.id} name={c.name} /> },
          { head: 'Days used', num: true, cell: c => `${n(c.days)} of 30` },
          { head: 'Calls', num: true, cell: c => n(c.calls) },
          { head: 'New leads', num: true, cell: c => n(c.leads) },
        ]} />
      </Card>
    </>
  );
}

const sheets = d => ({
  'Parts of the CRM': d.parts.map(p => ({ Part: p.label, Companies: p.value, Share: share(p.value, d.companies) })),
  Businesses: d.industries.map(i => ({ Business: industryLabel(i.industry), Companies: i.n })),
  Languages: d.languages.map(l => ({ Language: langInfo(l.language).name, People: l.n })),
  Devices: d.devices.map(x => ({ Device: x.label, Number: x.value })),
  'Lead sources': d.sources.map(s => ({ Source: SOURCE_KINDS[s.kind]?.label ?? s.kind, Companies: s.companies, Leads: s.leads })),
  'Busy hours': d.heat.map(h => ({ Day: DAYS[h.day - 1], Hour: hour(h.hour), Visits: h.people })),
  'Busiest companies': d.top.map(c => ({ Company: c.name, 'Days used in 30': c.days, Calls: c.calls, 'New leads': c.leads })),
});
