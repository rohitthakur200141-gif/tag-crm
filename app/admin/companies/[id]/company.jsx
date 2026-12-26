'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../../components/icons';
import { useSession } from '../../../components/ui';
import { BarChart, SERIES } from '../../../components/charts';
import { Kpi, Panel } from '../../../components/stat-cards';
import { PANEL_ACTIONS, ROLES } from '@/lib/admin-kinds';
import { periodText } from '@/lib/plans';
import { Card, Facts, Head, List, Loaded, LogList, PaidBadge, PersonCell, Reach, Seen, StateBadge, Sure, dayOf, endsText, howPaid, industryLabel, minutesText, n, people, planLabel, rs, useAct, useLoad } from '../../parts';
import { AddDays, Block, ChangePlan, SavePayment } from './forms';

const at = (day, options) => new Date(day + 'T00:00').toLocaleDateString('en-IN', options);

export default function Company({ id, start }) {
  const from = useLoad('/api/admin/companies/' + encodeURIComponent(id));
  const c = from.data?.company;
  return (
    <>
      <Head back={['/admin/companies', 'All companies']} title={c ? c.name : 'Company'} right={c && <Reach big name={c.owner ?? c.name} phone={c.phone} email={c.email} />}>
        {c && <>{industryLabel(c.industry)}, with TAG CRM since {dayOf(c.joined)}. Owner: {c.owner ?? 'nobody'}.</>}
      </Head>
      <Loaded from={from} what="this company">{() => <Details c={c} reload={from.reload} start={start} />}</Loaded>
    </>
  );
}

function Details({ c, reload, start }) {
  const router = useRouter(), me = useSession();
  const [open, setOpen] = useState(start);
  const close = () => setOpen(null);
  const [act, busy] = useAct('/api/admin/companies/' + c.id, reload);
  const [remove, removing] = useAct('/api/admin/companies/' + c.id, () => router.replace('/admin/companies'));
  const here = c.team.filter(p => p.today).length, used = c.days.filter(d => d.people).length;
  const running = c.state === 'trial' || c.state === 'plan';
  const simple = {
    end: { title: 'End their plan now?', yes: 'End the plan', danger: true, text: <>Calling and new leads stop for {c.name} at once. They can still sign in, see and download everything, and buy a plan.</> },
    autopay_off: { title: 'Cancel auto-pay?', yes: 'Cancel auto-pay', danger: true, text: <>Nothing more is taken from their account. Their plan runs until {dayOf(c.ends)}. They can switch auto-pay on again themselves.</> },
    unblock: { title: 'Open this company again?', yes: 'Open again', text: <>Everyone at {c.name} can sign in again, and their pages work again.</> },
  }[open];
  return (
    <>
      {c.state === 'blocked' && <div className="notice danger adm-note"><Icon name="lock" /><div className="grow"><strong>Blocked since {dayOf(c.blockedAt)}.</strong> Nobody there can sign in and nothing is sent for them. New leads are still kept.{c.blockedReason && <> Reason: {c.blockedReason}</>}</div><button className="btn btn-sm" onClick={() => setOpen('unblock')}>Open again</button></div>}
      <div className="kpis">
        <Kpi icon="tag" tone="brand" value={<span className="adm-word">{planLabel(c.plan)}</span>} label="Plan" bad={c.state === 'ended' || c.state === 'blocked'}><span className="growth">{endsText(c.ends, c.state)}{c.autopay && ' · auto-pay on'}</span></Kpi>
        <Kpi icon="users" tone="green" value={`${n(here)} of ${n(c.people)}`} label="People active today"><span className="growth">Last here: <Seen at={c.lastActive} /></span></Kpi>
        <Kpi icon="phone" tone="blue" value={n(c.calls)} label="Calls noted"><span className="growth">{n(c.leads)} leads</span></Kpi>
        <Kpi icon="card" tone="violet" value={rs(c.paid)} label="Paid in total"><span className="growth">{n(c.payments.filter(p => p.status === 'paid' && !p.test).length)} payments</span></Kpi>
      </div>

      <div className="an-grid">
        <Card icon="card" title="Plan and payments" hint="What you change here works for them at once.">
          <Facts rows={[
            ['Plan', <><StateBadge key="b" state={c.state} plan={c.plan} /> {c.state !== 'plan' && c.plan !== 'trial' && planLabel(c.plan)}</>],
            ['Users', `${n(c.people)} of ${n(c.seats)} in use`],
            [running ? 'Runs until' : 'Ended on', c.state === 'waiting' ? 'Trial not started' : dayOf(c.ends)],
            ['Auto-pay', c.mandate ? `On since ${dayOf(c.mandate.since)}: ${rs(c.mandate.amount)} for ${planLabel(c.mandate.plan)}` : 'Off'],
            ['Automation (paid extra)', <label key="a" className="switch-mini" title={c.automation ? 'On' : 'Off'}><input type="checkbox" checked={c.automation} disabled={busy} onChange={e => act({ action: 'automation', on: e.target.checked })} aria-label="Automation (paid extra)" /><span /></label>],
          ]} />
          <div className="adm-acts card-pad">
            <button className="btn btn-primary" onClick={() => setOpen('payment')}><Icon name="plus" />Save a payment</button>
            <button className="btn" onClick={() => setOpen('extend')}><Icon name="calendar" />Add days</button>
            <button className="btn" onClick={() => setOpen('plan')}><Icon name="edit" />Change plan</button>
            {c.autopay && <button className="btn" onClick={() => setOpen('autopay_off')}><Icon name="x" />Cancel auto-pay</button>}
            {running && !c.autopay && <button className="btn btn-danger" onClick={() => setOpen('end')}><Icon name="stop" />End plan</button>}
          </div>
        </Card>
        <Panel icon="chart" title="Last 30 days" hint={`Used on ${used} of 30 days, about ${minutesText(c.days.reduce((a, d) => a + d.minutes, 0))} in all.`} empty={!used && 'Nobody there used it in the last 30 days.'} table={{ head: ['Day', 'People', 'About'], rows: [...c.days].reverse().filter(d => d.people).map(d => [at(d.day, { weekday: 'short', day: 'numeric', month: 'short' }), n(d.people), minutesText(d.minutes)]) }}>
          <BarChart data={c.days} least={4} format={n} label="People using TAG CRM each day" keyOf={x => x.day} labelOf={x => at(x.day, { day: 'numeric', month: 'short' })} titleOf={x => at(x.day, { weekday: 'long', day: 'numeric', month: 'short' })} series={[{ key: 'people', label: 'People', color: SERIES.blue }]} />
        </Panel>
      </div>

      <Card icon="users" title="Their team" hint={`${people(c.people)} can sign in. Tap a name to help them.`}>
        <List rows={c.team} empty="Nobody." onOpen={p => router.push(`/admin/contacts/${p.id}`)} cols={[
          { head: 'Person', main: true, cell: p => <PersonCell p={p} /> },
          { head: 'Role', cell: p => <>{ROLES[p.role]}{!p.active && <> <span className="badge badge-red">Off</span></>}</> },
          { head: 'Mobile', cell: p => p.phone || 'Not given' },
          { head: 'Email', cell: p => <span className={'badge ' + (p.verified ? 'ok' : 'badge-amber')}>{p.verified ? 'Confirmed' : 'Not confirmed'}</span> },
          { head: 'Last here', cell: p => <Seen at={p.lastActive} /> },
          { head: 'Contact', last: true, cell: p => <Reach name={p.name} phone={p.phone} email={p.email} /> },
        ]} />
      </Card>

      <div className="an-grid">
        <Card icon="table" title="What they keep here" hint="Only how much. What is inside stays private."><dl className="adm-holds">{c.holds.map(h => <div key={h.label} className={h.value ? '' : 'none'}><dd>{n(h.value)}</dd><dt>{h.label}</dt></div>)}</dl></Card>
        <Note c={c} act={act} busy={busy} />
      </div>

      <Card icon="card" title="Their payments" hint="Newest first.">
        <List rows={c.payments} empty="No payments yet." cols={[
          { head: 'Date', main: true, cell: p => <strong>{dayOf(p.paidAt ?? p.createdAt)}</strong> },
          { head: 'Plan', cell: p => `${p.planName}, ${p.seats} ${p.seats === 1 ? 'user' : 'users'}, ${periodText(p.period)}` },
          { head: 'Amount', num: true, cell: p => <b>{rs(p.amount)}</b> },
          { head: 'Status', cell: p => <PaidBadge p={p} /> },
          { head: 'How', cell: howPaid },
        ]} />
      </Card>

      <div className="an-grid">
        <Card icon="list" title="What happened" hint="The newest 30 at this company."><LogList items={c.log} empty="Nothing noted yet." /></Card>
        <Card icon="shield" title="What you did here" hint="Everything changed from this panel."><LogList items={c.done.map(d => ({ ...d, label: PANEL_ACTIONS[d.action] ?? d.action }))} empty="Nothing changed from this panel yet." /></Card>
      </div>

      <Card icon="lock" title="Close this account" hint={c.ours ? 'This is your own company, so it can’t be blocked or deleted.' : 'Blocking can be undone. Deleting can’t.'} pad>
        {c.ours ? <p className="hint">Nothing to do here.</p> : (
          <div className="adm-acts">
            {c.state === 'blocked' ? <button className="btn" onClick={() => setOpen('unblock')}><Icon name="check" />Open again</button> : <button className="btn btn-danger" onClick={() => setOpen('block')}><Icon name="lock" />Block this company</button>}
            {me.platform === 'main' && c.state === 'blocked' && <button className="btn btn-danger" onClick={() => setOpen('delete')}><Icon name="trash" />Delete for good</button>}
            {c.state !== 'blocked' && <span className="hint">To delete a company, block it first.</span>}
          </div>
        )}
      </Card>

      {open === 'extend' && <AddDays c={c} act={act} busy={busy} onClose={close} />}
      {open === 'plan' && <ChangePlan c={c} act={act} busy={busy} onClose={close} />}
      {open === 'payment' && <SavePayment c={c} act={act} busy={busy} onClose={close} />}
      {open === 'block' && <Block c={c} act={act} busy={busy} onClose={close} />}
      {simple && <Sure title={simple.title} yes={simple.yes} danger={simple.danger} busy={busy} onClose={close} onYes={async () => { if (await act({ action: open })) close(); }}><p>{simple.text}</p></Sure>}
      {open === 'delete' && <Sure title="Delete this company for good?" yes="Delete for good" danger word={c.name} busy={removing} onClose={close} onYes={name => remove({ name }, 'DELETE')}>
        <p>This deletes <b>{c.name}</b>, its {people(c.team.length)} and everything they saved: {n(c.leads)} leads, {n(c.calls)} calls and all the rest. <b>It can’t be undone.</b></p>
        <p>What they paid you stays in your payments list.</p>
      </Sure>}
    </>
  );
}

function Note({ c, act, busy }) {
  const [text, setText] = useState(c.note);
  return (
    <Card icon="edit" title="Your private note" hint="Only this panel shows it. The customer never sees it." pad>
      <form onSubmit={e => { e.preventDefault(); act({ action: 'note', note: text }); }}>
        <textarea className="textarea" rows={7} maxLength={3000} value={text} onChange={e => setText(e.target.value)} placeholder="For example: wants a demo for the whole team in January." aria-label="Your private note" />
        <div className="modal-actions"><button className="btn btn-primary" disabled={busy || text.trim() === c.note}>{busy ? 'Saving…' : 'Save note'}</button></div>
      </form>
    </Card>
  );
}
