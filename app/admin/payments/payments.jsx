'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../components/icons';
import { Modal, api, useToast } from '../../components/ui';
import { BarChart, SERIES } from '../../components/charts';
import { Change, Kpi, Panel } from '../../components/stat-cards';
import { excel } from '../../(app)/reports/tabs';
import { periodText } from '@/lib/plans';
import { Card, Chips, CompanyLink, Head, List, Loaded, More, PaidBadge, SearchBox, StateBadge, dayOf, dayShort, howPaid, known, n, planLabel, rs, timeOf, todayKey, useFilters, useLoad, usePages } from '../parts';

const SHOWS = { all: 'All', paid: 'Paid', created: 'Not finished', failed: 'Failed' };
const month = (key, options) => new Date(key + '-01T00:00').toLocaleDateString('en-IN', options);

// Money: what came in, from whom, and who pays automatically.
export default function Payments() {
  const toast = useToast();
  const [f, set] = useFilters({ status: 'all' });
  const status = known(SHOWS, f.status, 'all');
  const [q, setQ] = useState('');
  const [choosing, setChoosing] = useState(false);
  const path = `/api/admin/payments?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const from = usePages(path);
  const download = async () => {
    try {
      const { rows } = await api(path + '&all=1');
      await excel(`tag-crm-payments-${todayKey()}.xlsx`, { Payments: rows.map(p => ({ Date: dayOf(p.paidAt ?? p.createdAt), Company: p.company, 'Paid by': p.payer ?? '', Mobile: p.phone ?? '', Plan: p.planName, Users: p.seats, For: periodText(p.period), 'Amount (₹)': p.amount, Status: SHOWS[p.status] ?? p.status, 'Real money': p.test ? 'No, a test' : 'Yes', How: howPaid(p), Reference: p.reference ?? '' })) });
    } catch (e) { toast(e.message, true); }
  };
  return (
    <>
      <Head eyebrow="Money" title={<>Payments you <em>received</em></>} right={<button className="btn btn-primary" onClick={() => setChoosing(true)}><Icon name="plus" />Save a payment</button>}>
        Online payments come here by themselves. Add the ones you got by UPI, bank or cash.
      </Head>
      <Loaded from={from} what="the payments">{d => (
        <>
          <div className="kpis">
            <Kpi icon="card" tone="green" value={rs(d.sum.total)} label="Received in total"><span className="growth">{n(d.sum.paid)} {d.sum.paid === 1 ? 'payment' : 'payments'}</span></Kpi>
            <Kpi icon="calendar" tone="brand" value={rs(d.sum.thisMonth)} label="This month"><Change now={d.sum.thisMonth} then={d.sum.lastMonth} /></Kpi>
            <Kpi icon="clock" tone="blue" value={rs(d.sum.lastMonth)} label="Last month"><span className="growth">{month(d.months.at(-2).month, { month: 'long', year: 'numeric' })}</span></Kpi>
            <Kpi icon="alert" tone="amber" value={n(d.sum.unfinished)} label="Started, not paid"><span className="growth">in the last 7 days{d.sum.failed ? ` · ${n(d.sum.failed)} failed` : ''}</span></Kpi>
          </div>
          <div className="an-grid">
            <Panel icon="chart" title="Money each month" hint="The last 12 months. Test payments are not counted." empty={!d.sum.total && 'No payments yet.'} table={{ head: ['Month', 'Received', 'Payments'], rows: [...d.months].reverse().map(m => [month(m.month, { month: 'long', year: 'numeric' }), rs(m.money), n(m.n)]) }}>
              <BarChart data={d.months} format={rs} label="Money received each month" keyOf={x => x.month} labelOf={x => month(x.month, { month: 'short' })} titleOf={x => month(x.month, { month: 'long', year: 'numeric' })} series={[{ key: 'money', label: 'Received', color: SERIES.blue }]} />
            </Panel>
            <Card icon="bolt" title="Auto-pay" hint="Who pays by themselves every 28 days.">
              {d.mandates.length ? <ul className="adm-rows adm-short">{d.mandates.map(m => <li key={m.id}><CompanyLink id={m.companyId} name={m.company}>{m.planName}, {n(m.seats)} {m.seats === 1 ? 'user' : 'users'} · {m.status === 'active' ? `next about ${dayShort(m.ends)}` : `stopped ${dayShort(m.endedAt)}`}</CompanyLink><b>{rs(m.amount)}</b><span className={'badge ' + (m.status === 'active' ? 'ok' : 'muted')}>{m.status === 'active' ? 'On' : 'Off'}</span></li>)}</ul> : <p className="hint adm-none">Nobody is on auto-pay yet.</p>}
            </Card>
          </div>
          <Card icon="list" title="All payments" hint="“Not finished” means they opened the payment page and left. A call often helps." right={<button className="btn btn-sm" onClick={download}><Icon name="download" />Excel</button>}>
            <div className="filter-bar">
              <SearchBox placeholder="Find a company, person or reference" onChange={setQ} />
              <Chips label="Status" options={SHOWS} value={status} onChange={v => set({ status: v })} />
            </div>
            <List rows={d.rows} empty="No payments here." cols={[
              { head: 'Company', main: true, cell: p => <CompanyLink id={p.companyId} name={p.company}>{p.payer}</CompanyLink> },
              { head: 'Amount', num: true, cell: p => <b>{rs(p.amount)}</b> },
              { head: 'Status', cell: p => <PaidBadge p={p} /> },
              { head: 'Plan', cell: p => `${p.planName}, ${p.seats} ${p.seats === 1 ? 'user' : 'users'}, ${periodText(p.period)}` },
              { head: 'Date', cell: p => `${dayShort(p.paidAt ?? p.createdAt)}, ${timeOf(p.paidAt ?? p.createdAt)}` },
              { head: 'How', cell: p => <span className="adm-ref">{howPaid(p)}</span> },
            ]} />
            <More from={from} />
          </Card>
        </>
      )}</Loaded>
      {choosing && <ChooseCompany onClose={() => setChoosing(false)} />}
    </>
  );
}

// Which company paid? Then its page opens with the payment window.
function ChooseCompany({ onClose }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const from = useLoad(`/api/admin/companies?sort=name${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  return (
    <Modal title="Who paid you?" onClose={onClose}>
      <SearchBox placeholder="Find the company, person or number" onChange={setQ} />
      <Loaded from={from} what="the companies">{d => (d.rows.length ? <ul className="adm-rows adm-short adm-choose">{d.rows.map(c => <li key={c.id}><button className="adm-co adm-open" onClick={() => router.push(`/admin/companies/${c.id}?do=payment`)}><strong>{c.name}</strong><small>{c.owner} · {c.state === 'plan' ? planLabel(c.plan) : c.phone || c.email}</small></button><StateBadge state={c.state} plan={c.plan} /></li>)}</ul> : <p className="hint adm-none">No company matches. They need a login first.</p>)}</Loaded>
      <div className="modal-actions"><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}
