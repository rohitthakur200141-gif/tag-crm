'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Modal, api, useToast } from '../../components/ui';
import { excel } from '../../(app)/reports/tabs';
import { ENQUIRY_FROM, ENQUIRY_STATES } from '@/lib/admin-kinds';
import { Card, Chips, Facts, Field, Head, List, Loaded, More, Reach, SearchBox, Sure, dayOf, dayShort, known, save, timeOf, todayKey, useAct, useFilters, usePages, vcards } from '../parts';
import { useWaiting } from '../admin-shell';
import { ContactTabs } from '../contacts/contacts';
import { AddContact } from './contact-form';

const SHOWS = { all: 'All', ...ENQUIRY_STATES };
const TONE = { new: 'badge-brand', contacted: 'badge-amber', customer: 'ok', closed: 'muted' };
const wants = e => e.service || (e.source === 'manual' ? 'Contact' : 'A call');
const goodTime = e => [e.day && dayShort(e.day), e.time].filter(Boolean).join(', ');

// Requests from the website and from inside the CRM, and contacts saved by hand.
export default function Enquiries() {
  const toast = useToast(), setWaiting = useWaiting();
  const [f, set] = useFilters({ status: 'all' });
  const status = known(SHOWS, f.status, 'all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // the contact in the window, or 'add'
  const from = usePages(`/api/admin/enquiries?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const fresh = !q && from.data ? from.data.counts.new : null;
  useEffect(() => { if (fresh !== null) setWaiting(fresh); }, [fresh, setWaiting]);
  const everyone = async () => (await api(`/api/admin/enquiries?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}&all=1`)).rows;
  const run = fn => async () => { try { await fn(await everyone()); } catch (e) { toast(e.message, true); } };
  return (
    <>
      <Head eyebrow="People" title={<>Enquiries and <em>saved contacts</em></>} right={<button className="btn btn-primary" onClick={() => setOpen('add')}><Icon name="plus" />Add contact</button>}>
        Everyone who asked for something on the website or in the CRM, and people you add yourself.
      </Head>
      <ContactTabs on="enquiries" />
      <Card icon="chat" title="Enquiries and saved contacts" hint="New ones are on top. Tap one to read it and note what you did."
        right={<div className="row-gap adm-tools">
          <button className="btn btn-sm" onClick={run(rows => { save(`tag-crm-enquiries-${todayKey()}.vcf`, 'text/vcard;charset=utf-8', vcards(rows.map(e => ({ ...e, note: e.service })))); toast('Saved in a file. Open it on your phone to add them all.'); })}><Icon name="mobile" />To my phone</button>
          <button className="btn btn-sm" onClick={run(rows => excel(`tag-crm-enquiries-${todayKey()}.xlsx`, { Enquiries: rows.map(e => ({ Name: e.name, Mobile: e.phone, Email: e.email, Company: e.company, 'Asked for': wants(e), Message: e.message, 'Good time': goodTime(e), Status: ENQUIRY_STATES[e.status], From: ENQUIRY_FROM[e.source], 'Our note': e.note, Received: `${dayOf(e.createdAt)}, ${timeOf(e.createdAt)}` })) }))}><Icon name="download" />Excel</button>
        </div>}>
        <div className="filter-bar">
          <SearchBox placeholder="Find a name, number, email or service" onChange={setQ} />
          <Chips label="Status" options={SHOWS} counts={from.data?.counts} value={status} onChange={v => set({ status: v })} />
        </div>
        <Loaded from={from} what="the enquiries">{d => (
          <>
            <List rows={d.rows} onOpen={e => setOpen(e)} empty={q ? 'Nobody matches. Try fewer letters.' : 'Nothing here yet. Requests from the website and the CRM come here by themselves.'} cols={[
              { head: 'Name', main: true, cell: e => <button className="adm-co adm-open" onClick={() => setOpen(e)}><strong>{e.name}</strong><small>{e.company || e.email || e.phone}</small></button> },
              { head: 'Mobile', cell: e => (e.phone ? <a className="adm-num" href={'tel:' + e.phone}>{e.phone}</a> : <span className="hint">Not given</span>) },
              { head: 'Asked for', cell: e => wants(e) },
              { head: 'Good time', cell: e => goodTime(e) || <span className="hint">Any time</span> },
              { head: 'Status', cell: e => <span className={'badge ' + TONE[e.status]}>{ENQUIRY_STATES[e.status]}</span> },
              { head: 'From', cell: e => ENQUIRY_FROM[e.source] },
              { head: 'Received', cell: e => dayShort(e.createdAt) },
              { head: 'Contact', last: true, cell: e => <Reach name={e.name} phone={e.phone} email={e.email} /> },
            ]} />
            <More from={from} />
          </>
        )}</Loaded>
      </Card>
      {open === 'add' && <AddContact onClose={() => setOpen(null)} onSaved={from.reload} />}
      {open && open !== 'add' && <One key={open.id} e={open} onClose={() => setOpen(null)} reload={from.reload} />}
    </>
  );
}

function One({ e, onClose, reload }) {
  const toast = useToast();
  const [act, busy] = useAct('/api/admin/enquiries/' + e.id, reload);
  const [status, setStatus] = useState(e.status);
  const [note, setNote] = useState(e.note);
  const [more, setMore] = useState(null); // 'change' or 'delete'
  const [adding, setAdding] = useState(false);
  const toLeads = async () => {
    setAdding(true);
    try {
      const details = Object.fromEntries([['Company', e.company], ['Interested in', e.service], ['Message', e.message], ['Good time', goodTime(e)]].filter(([, v]) => v));
      const r = await api('/api/leads/import', { method: 'POST', body: { source: 'TAG CRM enquiry', leads: [{ name: e.name, phone: e.phone, email: e.email, details }] } });
      toast(r.added ? `${e.name} is now a lead in your own CRM.` : `${e.name} is already in your leads.`);
    } catch (x) { toast(x.message, true); }
    setAdding(false);
  };
  if (more === 'change') return <AddContact contact={{ ...e, status, note }} onClose={onClose} onSaved={reload} />;
  if (more === 'delete') return <Sure title="Delete this contact?" yes="Delete" danger busy={busy} onClose={() => setMore(null)} onYes={async () => { if (await act(undefined, 'DELETE')) onClose(); }}><p><b>{e.name}</b> is deleted from this list for good. Do this when they ask you to forget them, or when it was a mistake.</p></Sure>;
  return (
    <Modal title={e.name} onClose={onClose}>
      <Reach big name={e.name} phone={e.phone} email={e.email} />
      <Facts rows={[
        ['Asked for', wants(e)],
        e.message && ['Message', <span key="m" className="adm-said">{e.message}</span>],
        goodTime(e) && ['Good time', goodTime(e)],
        e.phone && ['Mobile', e.phone], e.email && ['Email', e.email], e.company && ['Company', e.company],
        e.industry && ['Business', e.industry], e.size && ['Team size', e.size], e.region && ['Place', e.region],
        ['Came from', `${ENQUIRY_FROM[e.source]}${e.page ? ` (${e.page})` : ''}, ${dayOf(e.createdAt)}, ${timeOf(e.createdAt)}`],
        e.userId && ['Login', <Link key="l" href={`/admin/contacts/${e.userId}`}>They have a login: open it</Link>],
      ]} />
      <form onSubmit={async x => { x.preventDefault(); if (await act({ status, note }, 'PATCH')) onClose(); }}>
        <Field label="Status"><select className="select" value={status} onChange={x => setStatus(x.target.value)}>{Object.entries(ENQUIRY_STATES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></Field>
        <Field label="Your note"><textarea className="textarea" rows={3} maxLength={1500} value={note} onChange={x => setNote(x.target.value)} placeholder="What you agreed, when to call again" /></Field>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          {e.phone && <button type="button" className="btn" onClick={toLeads} disabled={adding}><Icon name="plus" />{adding ? 'Adding…' : 'Add to my leads'}</button>}
          {e.source === 'manual' && <button type="button" className="btn" onClick={() => setMore('change')}><Icon name="edit" />Change</button>}
          <button type="button" className="btn btn-danger" onClick={() => setMore('delete')}><Icon name="trash" />Delete</button>
        </div>
      </form>
    </Modal>
  );
}
