'use client';
import { useState } from 'react';
import { api, useToast } from '../../components/ui';
import { LOG_GROUPS, PANEL_ACTIONS } from '@/lib/admin-kinds';
import { Card, Chips, CompanyLink, Head, List, Loaded, SearchBox, dayShort, known, timeOf, useFilters, useLoad } from '../parts';

const GROUPS = { all: 'Everything', ...Object.fromEntries(Object.entries(LOG_GROUPS).map(([id, [text]]) => [id, text])), panel: 'This panel' };

// What happened in every company, and what was done from this panel.
export default function Log() {
  const [f, set] = useFilters({ show: 'all' });
  const show = known(GROUPS, f.show, 'all');
  const [q, setQ] = useState('');
  return (
    <>
      <Head eyebrow="Safety" title={<>Everything that <em>happened</em></>}>Sign-ins, payments, changes and downloads in every company, newest first.</Head>
      <Card icon="list" title="Activity log" hint="Names of your customers’ own leads are never shown here.">
        <div className="filter-bar">
          {show !== 'panel' && <SearchBox placeholder="Find a person or company" onChange={setQ} />}
          <Chips label="Show" options={GROUPS} value={show} onChange={v => set({ show: v })} />
        </div>
        {show === 'panel' ? <Panel /> : <All key={show + q} group={show} q={q} />}
      </Card>
    </>
  );
}

const when = i => <time dateTime={i.createdAt}>{dayShort(i.createdAt)}, {timeOf(i.createdAt)}</time>;

function All({ group, q }) {
  const toast = useToast();
  const path = `/api/admin/log?${group === 'all' ? '' : `group=${group}&`}${q ? `q=${encodeURIComponent(q)}&` : ''}`;
  const from = useLoad(path);
  const [older, setOlder] = useState({ items: [], more: null });
  const [adding, setAdding] = useState(false);
  const more = async last => {
    setAdding(true);
    try { const next = await api(`${path}before=${last}`); setOlder(o => ({ items: [...o.items, ...next.items], more: next.more })); } catch (e) { toast(e.message, true); }
    setAdding(false);
  };
  return (
    <Loaded from={from} what="the log">{d => {
      const items = [...d.items, ...older.items];
      return (
        <>
          <List rows={items} empty={q ? 'Nothing matches.' : 'Nothing here yet.'} cols={[
            { head: 'What', main: true, cell: i => <span className="adm-co"><strong>{i.label}</strong>{i.detail && <small className="adm-wrap">{i.detail}</small>}</span> },
            { head: 'Who', cell: i => i.userName || 'TAG CRM' },
            { head: 'Company', cell: i => <CompanyLink id={i.companyId} name={i.company} /> },
            { head: 'When', cell: when },
          ]} />
          {(older.more ?? d.more) && <p className="adm-more"><button className="btn" onClick={() => more(items.at(-1).id)} disabled={adding}>{adding ? 'Getting more…' : 'Show older'}</button></p>}
        </>
      );
    }}</Loaded>
  );
}

function Panel() {
  const from = useLoad('/api/admin/log?of=panel');
  return (
    <Loaded from={from} what="the log">{d => (
      <List rows={d.items} empty="Nothing was changed from this panel yet." cols={[
        { head: 'What', main: true, cell: i => <span className="adm-co"><strong>{PANEL_ACTIONS[i.action] ?? i.action}</strong>{i.detail && <small className="adm-wrap">{i.detail}</small>}</span> },
        { head: 'Who', cell: i => i.userName },
        { head: 'Company', cell: i => (i.company ? <CompanyLink id={i.there ? i.companyId : null} name={i.company} /> : '–') },
        { head: 'When', cell: when },
      ]} />
    )}</Loaded>
  );
}
