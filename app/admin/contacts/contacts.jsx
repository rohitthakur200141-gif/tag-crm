'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../components/icons';
import { api, useToast } from '../../components/ui';
import { excel } from '../../(app)/reports/tabs';
import { ENQUIRY_FROM, ENQUIRY_STATES, PEOPLE_SHOWS, ROLES, STATES } from '@/lib/admin-kinds';
import { langInfo } from '@/lib/i18n/languages';
import { AddContact } from '../enquiries/contact-form';
import { Card, Chips, CompanyLink, Head, List, Loaded, More, PersonCell, Reach, SearchBox, Seen, StateBadge, dayOf, dayShort, industryLabel, known, lastSeen, planLabel, save, todayKey, useFilters, usePages, vcards } from '../parts';

// Everyone who can sign in to TAG CRM, in every company. Requests and contacts saved by hand are on their own page.
export default function Contacts() {
  const router = useRouter();
  const [f, set] = useFilters({ show: 'all', role: '' });
  const show = known(PEOPLE_SHOWS, f.show, 'all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const filters = `?show=${show}${f.role ? `&role=${f.role}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const from = usePages('/api/admin/people' + filters);
  return (
    <>
      <Head eyebrow="People" title={<>All your <em>contacts</em></>} right={<button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add contact</button>}>
        Everyone with a login, in every company. New people appear here by themselves.
      </Head>
      <ContactTabs on="people" />
      <Card icon="users" title="People" hint="Tap a name for everything about them." right={<Downloads filters={filters} />}>
        <div className="filter-bar">
          <SearchBox placeholder="Find a name, number, email or company" onChange={setQ} />
          <select className="select" value={f.role} onChange={e => set({ role: e.target.value })} aria-label="Owners or their team"><option value="">All roles</option><option value="owner">Owners only</option><option value="team">Teams only</option></select>
          <Chips label="Show" options={PEOPLE_SHOWS} counts={from.data?.counts} value={show} onChange={v => set({ show: v })} />
        </div>
        <Loaded from={from} what="your contacts">{d => (
          <>
            <List rows={d.rows} onOpen={p => router.push(`/admin/contacts/${p.id}`)} empty={q ? 'Nobody matches. Try fewer letters.' : 'Nobody here.'} cols={[
              { head: 'Person', main: true, cell: p => <PersonCell p={p} /> },
              { head: 'Mobile', cell: p => (p.phone ? <a className="adm-num" href={'tel:' + p.phone}>{p.phone}</a> : <span className="hint">Not given</span>) },
              { head: 'Company', cell: p => <CompanyLink id={p.companyId} name={p.company}>{ROLES[p.role]} · {industryLabel(p.industry)}</CompanyLink> },
              { head: 'Plan', cell: p => (p.active ? <StateBadge state={p.state} plan={p.plan} /> : <span className="badge badge-red">Switched off</span>) },
              { head: 'Last here', cell: p => <Seen at={p.lastActive} /> },
              { head: 'Days in 30', num: true, cell: p => p.days30 },
              { head: 'Joined', cell: p => dayShort(p.joined) },
              { head: 'Contact', last: true, cell: p => <Reach name={p.name} phone={p.phone} email={p.email} /> },
            ]} />
            <More from={from} />
          </>
        )}</Loaded>
      </Card>
      {adding && <AddContact onClose={() => setAdding(false)} onSaved={() => router.push('/admin/enquiries')} />}
    </>
  );
}

// The two lists of contacts, one tap apart.
export function ContactTabs({ on }) {
  const router = useRouter();
  return (
    <div className="report-tabs" role="tablist" aria-label="Contacts">
      {[['people', 'With a login', '/admin/contacts'], ['enquiries', 'Enquiries and saved', '/admin/enquiries']].map(([id, text, href]) => <button key={id} role="tab" aria-selected={on === id} className={on === id ? 'on' : ''} onClick={() => on !== id && router.push(href)}>{text}</button>)}
    </div>
  );
}

// Takes the whole list that is chosen now (not only the fifty on screen).
function Downloads({ filters }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = fn => async () => { setBusy(true); try { await fn(); } catch (e) { toast(e.message, true); } setBusy(false); };
  const everyone = async () => (await api(`/api/admin/people${filters}&all=1`)).rows;
  const toExcel = async () => {
    const [people, more] = [await everyone(), (await api('/api/admin/enquiries?all=1')).rows];
    await excel(`tag-crm-contacts-${todayKey()}.xlsx`, {
      People: people.map(p => ({ Name: p.name, Mobile: p.phone ?? '', Email: p.email, 'Email confirmed': p.verified ? 'Yes' : 'No', Company: p.company, Role: ROLES[p.role], Business: industryLabel(p.industry), Plan: p.state === 'plan' ? planLabel(p.plan) : STATES[p.state], 'Last here': lastSeen(p.lastActive), 'Days used in 30': p.days30, Joined: dayOf(p.joined), Language: langInfo(p.language).name, Login: p.active ? 'On' : 'Off' })),
      'Enquiries and saved': more.map(e => ({ Name: e.name, Mobile: e.phone, Email: e.email, Company: e.company, 'Asked for': e.service, Message: e.message, 'Good day': e.day ?? '', 'Good time': e.time, Status: ENQUIRY_STATES[e.status], From: ENQUIRY_FROM[e.source], 'Our note': e.note, Received: dayOf(e.createdAt) })),
    });
  };
  const toPhone = async () => {
    const people = (await everyone()).filter(p => p.phone || p.email);
    if (!people.length) return toast('Nobody in this list has a number or email.', true);
    save(`tag-crm-contacts-${todayKey()}.vcf`, 'text/vcard;charset=utf-8', vcards(people.map(p => ({ ...p, note: `${ROLES[p.role]}, ${p.state === 'plan' ? planLabel(p.plan) : STATES[p.state]}` }))));
    toast(`${people.length} contacts saved in a file. Open it on your phone to add them all.`);
  };
  const copy = (key, what) => async () => {
    let list = [];
    const text = everyone().then(rows => { list = [...new Set(rows.map(p => p[key]).filter(Boolean))]; return list.join(', '); });
    // Safari copies only straight after a tap, so it gets a promise of the text instead of waiting for the list first.
    if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await text);
    toast(list.length ? `${list.length} ${what} copied.` : `Nobody in this list has ${what}.`, !list.length);
  };
  return (
    <div className="row-gap adm-tools">
      <button className="btn btn-sm" onClick={run(copy('phone', 'numbers'))} disabled={busy}><Icon name="copy" />Numbers</button>
      <button className="btn btn-sm" onClick={run(copy('email', 'emails'))} disabled={busy}><Icon name="copy" />Emails</button>
      <button className="btn btn-sm" onClick={run(toPhone)} disabled={busy}><Icon name="mobile" />To my phone</button>
      <button className="btn btn-sm" onClick={run(toExcel)} disabled={busy}><Icon name="download" />Excel</button>
    </div>
  );
}
