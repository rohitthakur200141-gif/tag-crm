'use client';
import { useState } from 'react';
import Link from 'next/link';
import Icon from '../../components/icons';
import { useSession } from '../../components/ui';
import { Card, Facts, Field, Head, Loaded, dayOf, n, timeOf, todayKey, useAct, useLoad } from '../parts';

// The message to every customer, who can open this panel, and how the server is doing.
export default function System() {
  const me = useSession();
  const from = useLoad('/api/admin/system');
  return (
    <>
      <Head eyebrow="TAG CRM" title={<>Settings and <em>server</em></>}>A message to all customers, who can open this panel, and whether everything works.</Head>
      {me.platform === 'main' && !me.twoFactor && <div className="notice warn adm-note"><Icon name="shield" /><div className="grow"><strong>Make this panel safer.</strong> It shows every customer, so switch on two-step sign-in for your own login.</div><Link className="btn btn-sm" href="/settings">Switch it on</Link></div>}
      <Loaded from={from} what="the settings">{d => (
        <>
          <div className="an-grid">
            <Message key={d.notice?.id ?? 'none'} notice={d.notice} reload={from.reload} />
            <Card icon="key" title="Who can open this panel" hint="Everyone else sees “page not found”.">
              <ul className="adm-rows">{d.helpers.map(h => (
                <li key={h.id}><Link className="adm-co" href={`/admin/contacts/${h.id}`}><strong>{h.name}{h.id === me.id && ' (you)'}</strong><small>{h.email} · {h.company}</small></Link>
                  <span className={'badge ' + (h.verified && (h.main || h.twoFactor) ? (h.main ? 'badge-brand' : 'ok') : 'badge-amber')}>{!h.verified ? 'Email not confirmed' : h.main ? 'Main admin' : h.twoFactor ? 'Helper' : 'Two-step is off: no access'}</span></li>
              ))}</ul>
              <p className="hint card-pad">To let someone help you, open their page in <Link href="/admin/contacts">Contacts</Link> and press “Let them open this panel”. Only the main admin can do this.</p>
            </Card>
          </div>
          <Card icon="bolt" title="Is everything working?" hint={`Checked just now. ${n(d.facts.signedIn)} devices are signed in.`} right={<button className="btn btn-sm" onClick={from.reload} disabled={from.loading}>{from.loading ? 'Checking…' : 'Check again'}</button>}>
            <ul className="adm-rows adm-checks">{d.checks.map(c => <li key={c.label}><span className={'adm-dot ' + (c.ok ? 'good' : c.ok === false ? 'bad' : '')}><Icon name={c.ok ? 'check' : c.ok === false ? 'alert' : 'info'} /></span><span className="adm-co"><strong>{c.label}</strong><small className="adm-wrap">{c.text}</small></span><span className={'badge ' + (c.ok ? 'ok' : c.ok === false ? 'badge-red' : 'muted')}>{c.ok ? 'Good' : c.ok === false ? 'Look at this' : 'Not in use'}</span></li>)}</ul>
            <Facts rows={[['CRM started', `${dayOf(d.facts.startedAt)}, ${timeOf(d.facts.startedAt)}`], d.facts.builtAt && ['This version made', `${dayOf(d.facts.builtAt)}, ${timeOf(d.facts.builtAt)}`], ['Customers write to', d.facts.support]]} />
          </Card>
        </>
      )}</Loaded>
    </>
  );
}

function Message({ notice, reload }) {
  const [act, busy] = useAct('/api/admin/system', reload);
  const [text, setText] = useState(notice?.text ?? '');
  const [important, setImportant] = useState(notice?.important ?? false);
  const [until, setUntil] = useState(notice?.until ?? '');
  const over = notice?.until && notice.until < todayKey();
  return (
    <Card icon="alert" title="Message to all customers" hint={notice && !over ? 'Customers see this at the top when they open the CRM.' : 'Shows at the top of everyone’s CRM until they close it.'} right={notice && <span className={'badge ' + (over ? 'muted' : 'ok')}>{over ? 'Over' : 'Showing'}</span>} pad>
      <form onSubmit={e => { e.preventDefault(); act({ text, important, until: until || null }); }}>
        <Field label="Message"><textarea className="textarea" rows={3} maxLength={300} required value={text} onChange={e => setText(e.target.value)} placeholder="For example: TAG CRM will be closed for 10 minutes tonight at 11 pm for an update." /></Field>
        <div className="field-grid">
          <Field label="Last day (can stay empty)"><input className="input" type="date" min={todayKey()} value={until} onChange={e => setUntil(e.target.value)} /></Field>
          <label className="toggle adm-toggle"><span className="switch-mini"><input type="checkbox" checked={important} onChange={e => setImportant(e.target.checked)} /><span /></span>Important (shown in red)</label>
        </div>
        <div className="modal-actions"><button className="btn btn-primary" disabled={busy || !text.trim()}>{busy ? 'Saving…' : notice ? 'Save the change' : 'Show it to everyone'}</button>{notice && <button type="button" className="btn" disabled={busy} onClick={() => act({ text: '' })}><Icon name="x" />Take it down</button>}</div>
      </form>
    </Card>
  );
}
