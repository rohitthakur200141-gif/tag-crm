'use client';
import { useState } from 'react';
import Icon from '../../../components/icons';
import { Modal, useSession } from '../../../components/ui';
import { BarChart, SERIES } from '../../../components/charts';
import { Kpi, Panel } from '../../../components/stat-cards';
import { ROLES } from '@/lib/admin-kinds';
import { langInfo } from '@/lib/i18n/languages';
import { Card, CompanyLink, Facts, Field, Head, Loaded, LogList, Reach, Seen, StateBadge, Sure, dayOf, industryLabel, minutesText, n, useAct, useLoad } from '../../parts';

const at = (day, options) => new Date(day + 'T00:00').toLocaleDateString('en-IN', options);

export default function Person({ id }) {
  const from = useLoad('/api/admin/people/' + encodeURIComponent(id));
  const p = from.data?.person;
  return (
    <>
      <Head back={['/admin/contacts', 'All contacts']} title={p ? p.name : 'Contact'} right={p && <Reach big name={p.name} phone={p.phone} email={p.email} />}>
        {p && <>{ROLES[p.role]} at {p.company}, with TAG CRM since {dayOf(p.joined)}.</>}
      </Head>
      <Loaded from={from} what="this contact">{() => <Details p={p} reload={from.reload} />}</Loaded>
    </>
  );
}

function Details({ p, reload }) {
  const [act, busy] = useAct('/api/admin/people/' + p.id, reload);
  const used = p.days.filter(d => d.people).length, minutes = p.days.reduce((a, d) => a + d.minutes, 0);
  return (
    <>
      {!p.active && <div className="notice danger adm-note"><Icon name="lock" /><div className="grow"><strong>This login is switched off.</strong> {p.name} can’t sign in.</div></div>}
      {p.state === 'blocked' && <div className="notice danger adm-note"><Icon name="lock" /><div className="grow"><strong>Their company is blocked.</strong> Nobody there can sign in.</div></div>}
      <div className="kpis">
        <Kpi icon="clock" tone="green" value={<span className="adm-word"><Seen at={p.lastActive} /></span>} label="Last here"><span className="growth">{p.sessions ? `Signed in on ${p.sessions} ${p.sessions === 1 ? 'device' : 'devices'}` : 'Not signed in anywhere'}</span></Kpi>
        <Kpi icon="calendar" tone="brand" value={`${used} of 30`} label="Days used"><span className="growth">{n(p.daysUsed)} days since they joined</span></Kpi>
        <Kpi icon="phone" tone="blue" value={n(p.calls)} label="Calls noted"><span className="growth">since they joined</span></Kpi>
        <Kpi icon="users" tone="violet" value={n(p.leads)} label="Leads they look after"><span className="growth">right now</span></Kpi>
      </div>
      <div className="an-grid">
        <Card icon="user" title="About them">
          <Facts rows={[
            ['Mobile', p.phone ? <a href={'tel:' + p.phone}>{p.phone}</a> : 'Not given'],
            ['Email', <><a href={'mailto:' + p.email}>{p.email}</a> <span className={'badge ' + (p.verifiedAt ? 'ok' : 'badge-amber')}>{p.verifiedAt ? 'Confirmed' : 'Not confirmed'}</span></>],
            ['Company', <CompanyLink key="c" id={p.companyId} name={p.company}>{industryLabel(p.industry)}</CompanyLink>],
            ['Plan', <StateBadge key="s" state={p.state} plan={p.plan} />],
            ['Role', ROLES[p.role]],
            ['Language', langInfo(p.language).name],
            ['Signs in with', [p.google && 'Google', p.passwordSet && 'Password'].filter(Boolean).join(' or ') || 'Nothing yet'],
            ['Two-step sign-in', p.twoFactorAt ? `On since ${dayOf(p.twoFactorAt)}` : 'Off'],
          ]} />
        </Card>
        <Panel icon="chart" title="Last 30 days" hint={`About ${minutesText(minutes)} in TAG CRM.`} empty={!used && 'Not used in the last 30 days.'} table={{ head: ['Day', 'About'], rows: [...p.days].reverse().filter(d => d.people).map(d => [at(d.day, { weekday: 'short', day: 'numeric', month: 'short' }), minutesText(d.minutes)]) }}>
          <BarChart data={p.days.map(d => ({ day: d.day, hours: d.minutes / 60 }))} least={1} format={v => minutesText(Math.round(v * 60))} label="Minutes in TAG CRM each day" keyOf={x => x.day} labelOf={x => at(x.day, { day: 'numeric', month: 'short' })} titleOf={x => at(x.day, { weekday: 'long', day: 'numeric', month: 'short' })} series={[{ key: 'hours', label: 'Time spent', color: SERIES.blue }]} />
        </Panel>
      </div>
      <Help p={p} act={act} busy={busy} />
      <div className="an-grid">
        <Card icon="mobile" title="Phone and computer" hint={`One of each. They can change each ${p.switchLimit} times in ${p.switchDays} days.`}>
          {p.devices.length ? <ul className="adm-rows">{p.devices.map(d => <li key={d.kind}><span className="adm-co"><strong>{d.label}</strong><small>{d.kind === 'phone' ? 'Phone' : 'Computer'} since {dayOf(d.since)} · changed {p.switches[d.kind] ?? 0} of {p.switchLimit} times</small></span><span className="hint"><Seen at={d.lastSeen} /></span></li>)}</ul> : <p className="hint adm-none">No phone or computer yet.</p>}
        </Card>
        <Card icon="list" title="What they did" hint="The newest 30. Their customers’ names are never shown.">
          <LogList items={p.log} empty="Nothing noted yet." who={false} />
        </Card>
      </div>
    </>
  );
}

// Everything we can do for this person, each with a plain “are you sure”.
function Help({ p, act, busy }) {
  const me = useSession();
  const [open, setOpen] = useState(null);
  const close = () => setOpen(null);
  const first = p.name.split(' ')[0], self = p.id === me.id;
  const here = self && me.platform === 'helper'; // the login that has this panel open
  const things = [
    ['edit', 'edit', 'Correct details', true],
    ['reset', 'key', 'Send password reset', p.active],
    ['verify', 'mail', 'Send email confirmation', !p.verifiedAt],
    ['devices', 'mobile', 'Allow a new device', Object.values(p.switches).some(Boolean)],
    ['twofactor', 'shield', 'Switch off two-step sign-in', Boolean(p.twoFactorAt)],
    ['signout', 'logout', 'Sign out everywhere', p.sessions > (here ? 1 : 0)],
    ['helper', 'star', p.platformAdmin ? 'Close this panel for them' : 'Let them open this panel', me.platform === 'main' && !p.main],
    ['off', 'lock', 'Switch this login off', p.active && p.role !== 'owner' && !self],
    ['on', 'check', 'Switch this login on', !p.active],
  ].filter(t => t[3]);
  const SURE = {
    reset: { title: 'Send a password reset?', yes: 'Send the email', text: <>We email a link to <b>{p.email}</b>. It works for 1 hour, and {first} chooses the new password. You never see it.</> },
    verify: { title: 'Send the confirmation again?', yes: 'Send the email', text: <>We email a link to <b>{p.email}</b>. If this address is wrong, correct it first.</> },
    devices: { title: 'Allow a new device?', yes: 'Allow it', text: <>{first} has changed phone or computer too often. This lets them change {p.switchLimit} times again.</> },
    twofactor: { title: 'Switch off two-step sign-in?', yes: 'Switch it off', danger: true, text: <>Do this only when {first} lost their phone. First call the number you know and make sure it is really them. After this, the password alone opens the account.</> },
    signout: { title: 'Sign out everywhere?', yes: 'Sign out', text: <>{first} is signed out on every phone and computer{here ? ' except this one' : ''}. Nothing is deleted, and they can sign in again.</> },
    off: { title: 'Switch this login off?', yes: 'Switch it off', danger: true, text: <>{first} can no longer sign in. Their leads and calls stay with the company. You can switch it on again.</> },
    on: { title: 'Switch this login on?', yes: 'Switch it on', text: <>{first} can sign in again.</> },
    helper: p.platformAdmin
      ? { title: 'Close this panel for them?', yes: 'Close it', text: <>{first} can no longer open the admin panel. Their own CRM stays the same.</> }
      : { title: 'Let them open this panel?', yes: 'Let them in', danger: true, text: <>{first} will see <b>every company, contact and payment</b>, and can change plans and logins. They can’t delete companies or let others in. They need a confirmed email and two-step sign-in.</> },
  };
  const sure = SURE[open];
  return (
    <Card icon="shield" title={`Help ${first}`} hint="Each one asks you first, and is written in the activity log." pad>
      <div className="adm-acts">{things.map(([id, icon, text]) => <button key={id} className={'btn' + (id === 'off' || id === 'twofactor' ? ' btn-danger' : '')} onClick={() => setOpen(id)}><Icon name={icon} />{text}</button>)}</div>
      {open === 'edit' && <Edit p={p} act={act} busy={busy} onClose={close} />}
      {sure && <Sure title={sure.title} yes={sure.yes} danger={sure.danger} busy={busy} onClose={close} onYes={async () => { if (await act({ action: open, ...(open === 'helper' ? { on: !p.platformAdmin } : {}) })) close(); }}><p>{sure.text}</p></Sure>}
    </Card>
  );
}

function Edit({ p, act, busy, onClose }) {
  const [f, setF] = useState({ name: p.name, phone: p.phone ?? '', email: p.email });
  const field = k => ({ value: f[k], onChange: e => setF(x => ({ ...x, [k]: e.target.value })) });
  return (
    <Modal title="Correct details" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'edit', ...f })) onClose(); }}>
        <Field label="Name"><input className="input" required maxLength={80} autoFocus {...field('name')} /></Field>
        <Field label="Mobile number"><input className="input" type="tel" {...field('phone')} /></Field>
        <Field label="Email" hint={p.verifiedAt ? 'Confirmed, so it can’t be changed here. That keeps accounts safe.' : 'Not confirmed yet. If you change it, we send a new link.'}><input className="input" type="email" required disabled={Boolean(p.verifiedAt)} {...field('email')} /></Field>
        <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}
