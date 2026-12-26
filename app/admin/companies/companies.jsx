'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../components/icons';
import { api, useToast } from '../../components/ui';
import { excel } from '../../(app)/reports/tabs';
import { COMPANY_SHOWS, COMPANY_SORTS, STATES } from '@/lib/admin-kinds';
import { Card, Chips, CompanyLink, Head, List, Loaded, More, Reach, SearchBox, Seen, StateBadge, dayOf, endsText, industryLabel, known, lastSeen, n, planLabel, rs, todayKey, useFilters, usePages } from '../parts';

// Every company on TAG CRM.
export default function Companies() {
  const router = useRouter(), toast = useToast();
  const [f, set] = useFilters({ show: 'all', sort: 'new' });
  const show = known(COMPANY_SHOWS, f.show, 'all'), sort = known(COMPANY_SORTS, f.sort, 'new');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/api/admin/companies?show=${show}&sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const from = usePages(path);
  const download = async () => {
    setBusy(true);
    try {
      const { rows } = await api(path + '&all=1');
      await excel(`tag-crm-companies-${todayKey()}.xlsx`, { Companies: rows.map(c => ({ Company: c.name, Business: industryLabel(c.industry), Plan: c.state === 'plan' ? planLabel(c.plan) : STATES[c.state], Users: c.seats, 'People now': c.people, Ends: dayOf(c.ends), 'Auto-pay': c.autopay ? 'On' : 'Off', Owner: c.owner ?? '', Mobile: c.phone ?? '', Email: c.email ?? '', Leads: c.leads, Calls: c.calls, 'Paid in total': c.paid, 'Last here': lastSeen(c.lastActive), Joined: dayOf(c.joined) })) });
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  };
  return (
    <>
      <Head eyebrow="Customers" title={<>All the <em>companies</em></>}>Tap a company to see everything, change its plan or save a payment.</Head>
      <Card icon="building" title="Companies" hint="Leads and calls are only counted. Their customers stay private." right={<button className="btn btn-sm" onClick={download} disabled={busy}><Icon name="download" />{busy ? 'Making…' : 'Excel'}</button>}>
        <div className="filter-bar">
          <SearchBox placeholder="Find a company, person, number or email" onChange={setQ} />
          <select className="select" value={sort} onChange={e => set({ sort: e.target.value })} aria-label="Order">{Object.entries(COMPANY_SORTS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
          <Chips label="Show" options={COMPANY_SHOWS} counts={from.data?.counts} value={show} onChange={v => set({ show: v })} />
        </div>
        <Loaded from={from} what="the companies">{d => (
          <>
            <List rows={d.rows} onOpen={c => router.push(`/admin/companies/${c.id}`)} empty={q ? 'No company matches. Try fewer letters.' : 'No company here.'} cols={[
              { head: 'Company', main: true, cell: c => <CompanyLink id={c.id} name={c.name}>{industryLabel(c.industry)}{c.noted && ' · has a note'}</CompanyLink> },
              { head: 'Owner', cell: c => <span className="adm-co"><strong>{c.owner ?? '–'}</strong><small>{c.phone || c.email}</small></span> },
              { head: 'Plan', cell: c => <span className="adm-plan"><StateBadge state={c.state} plan={c.plan} /><small className="hint">{c.autopay ? 'Auto-pay on' : c.state === 'blocked' ? 'Can’t sign in' : endsText(c.ends, c.state)}</small></span> },
              { head: 'People', num: true, cell: c => `${n(c.people)} of ${n(Math.max(c.seats, c.people))}` },
              { head: 'Leads', num: true, cell: c => n(c.leads) },
              { head: 'Calls', num: true, cell: c => n(c.calls) },
              { head: 'Paid', num: true, cell: c => rs(c.paid) },
              { head: 'Last here', cell: c => <Seen at={c.lastActive} /> },
              { head: 'Contact', last: true, cell: c => <Reach name={c.owner ?? c.name} phone={c.phone} email={c.email} /> },
            ]} />
            <More from={from} />
          </>
        )}</Loaded>
      </Card>
    </>
  );
}
