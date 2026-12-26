'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import Icon from '../components/icons';
import { Avatar, Modal, api, useToast } from '../components/ui';
import { STATES } from '@/lib/admin-kinds';
import { INDUSTRIES } from '@/lib/industries';
import { money } from '@/lib/deals';
import { PLANS } from '@/lib/plans';
import { intlNumber } from '@/lib/placeholders';

// Small pieces every screen of the admin panel uses. Days and times are always India's, as in the numbers themselves.
const ZONE = 'Asia/Kolkata';
const show = (d, options) => new Date(d).toLocaleString('en-IN', { timeZone: ZONE, ...options });
const dayKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: ZONE });
export const todayKey = () => dayKey(Date.now());
export const n = v => Math.round(Number(v ?? 0)).toLocaleString('en-IN');
export const rs = (v, short = false) => money(v ?? 0, short);
export const dayOf = d => (d ? show(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00+05:30' : d, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
// For lists: without the year while it is this year.
export const dayShort = d => (d && dayKey(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00+05:30' : d).slice(0, 4) === todayKey().slice(0, 4) ? dayOf(d).replace(/ \d{4}$/, '') : dayOf(d));
export const timeOf = d => show(d, { hour: 'numeric', minute: '2-digit' });
export const minutesText = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const planLabel = plan => (plan === 'trial' ? 'Free trial' : PLANS[plan]?.name ?? plan);
export const industryLabel = id => INDUSTRIES[id]?.label ?? 'Other';
export const people = v => `${n(v)} ${v === 1 ? 'person' : 'people'}`;

// "Online now", "Today, 5:32 pm", "Yesterday", "4 days ago", "12 Nov 2026" or "Never".
export function lastSeen(d) {
  if (!d) return 'Never';
  if (Date.now() - new Date(d) < 10 * 6e4) return 'Online now';
  const days = Math.round((Date.parse(todayKey()) - Date.parse(dayKey(d))) / 864e5);
  return days <= 0 ? `Today, ${timeOf(d)}` : days === 1 ? `Yesterday, ${timeOf(d)}` : days < 30 ? `${days} days ago` : dayShort(d);
}
export const Seen = ({ at }) => { const text = lastSeen(at); return <span className={text === 'Online now' ? 'adm-online' : ''} title={at ? `${dayOf(at)}, ${timeOf(at)}` : undefined}>{text}</span>; };

// How long a plan still runs, in words.
export function endsText(ends, state) {
  if (state === 'waiting') return 'Trial not started';
  const days = Math.ceil((new Date(ends) - Date.now()) / 864e5);
  return days > 1 ? `${days} days left` : days === 1 ? 'Ends within a day' : `Ended ${dayShort(ends)}`;
}

// ---------- loading ----------
export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    setState(s => ({ ...s, error: '', loading: true }));
    api(path).then(data => live && setState({ data, error: '', loading: false })).catch(e => live && setState(s => ({ ...s, error: e.message, loading: false })));
    return () => { live = false; };
  }, [path, turn]);
  return { ...state, reload: useCallback(() => setTurn(t => t + 1), []) };
}

// A long list, fifty rows at a time. path: with its filters, without the page (it must contain a “?”).
export function usePages(path) {
  const from = useLoad(path), toast = useToast();
  const [extra, setExtra] = useState({ path, rows: [], page: 0, more: null });
  const [adding, setAdding] = useState(false);
  const now = useRef(path);
  now.current = path;
  const added = extra.path === path && extra.of === from.data ? extra : { rows: [], page: 0, more: null };
  const more = async () => {
    setAdding(true);
    try {
      const next = await api(`${path}&page=${added.page + 1}`);
      if (now.current === path) setExtra({ path, of: from.data, rows: [...added.rows, ...next.rows], page: added.page + 1, more: next.more });
    } catch (e) { toast(e.message, true); }
    setAdding(false);
  };
  // Someone new may have joined meanwhile and pushed a row to the next page: show it once.
  const data = from.data && { ...from.data, rows: [...new Map([...from.data.rows, ...added.rows].map(r => [r.id, r])).values()], more: added.more ?? from.data.more };
  return { ...from, data, more, adding };
}
export const More = ({ from }) => from.data?.more && <p className="adm-more"><button className="btn" onClick={from.more} disabled={from.adding}>{from.adding ? 'Getting more…' : 'Show more'}</button></p>;

// Filters live in the address, so “back” returns to the same list. What someone typed to search stays out of it.
export function useFilters(defaults) {
  const params = useSearchParams(), path = usePathname();
  const value = Object.fromEntries(Object.entries(defaults).map(([k, d]) => [k, params.get(k) || d]));
  const set = change => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v && v !== defaults[k]) next.set(k, v); else next.delete(k);
    window.history.replaceState(null, '', path + (next.size ? '?' + next : ''));
  };
  return [value, set];
}
export const known = (options, v, other) => (Object.hasOwn(options, v ?? '') ? v : other);

export function Loaded({ from, children, what = 'the numbers' }) {
  const { data, error, loading, reload } = from;
  return (
    <>
      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{error}</div><button className="btn btn-sm" onClick={reload}>Try again</button></div>}
      {data ? <div className={loading ? 'an-loading' : ''} aria-busy={loading}>{children(data)}</div> : !error && <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Getting {what}…</div>}
    </>
  );
}

// ---------- layout ----------
export function Head({ eyebrow, title, children, right, back }) {
  return (
    <div className="page-head">
      <div>
        {back ? <Link className="eyebrow adm-up" href={back[0]}>{back[1]}</Link> : <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {right && <div className="row-gap report-actions">{right}</div>}
    </div>
  );
}

export function Card({ icon, title, hint, right, children, pad = false, wide = false }) {
  return (
    <section className={'card adm-card' + (wide ? ' wide' : '')}>
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>{right}</div>
      {pad ? <div className="card-pad">{children}</div> : children}
    </section>
  );
}

export const Field = ({ label, hint, children }) => <label className="field adm-field"><span className="label">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;

// options: { id: 'Name' }; counts: { id: number }.
export function Chips({ options, counts, value, onChange, label }) {
  return (
    <div className="segmented small adm-chips" role="group" aria-label={label}>
      {Object.entries(options).map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{text}{counts && <span className="count">{n(counts[id])}</span>}</button>)}
    </div>
  );
}

// Tells the page what was typed once the person stops typing.
export function SearchBox({ onChange, placeholder }) {
  const [text, setText] = useState('');
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const type = v => { setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => onChange(v.trim()), 300); };
  return <div className="search grow"><Icon name="search" /><input className="input" type="search" value={text} onChange={e => type(e.target.value)} placeholder={placeholder} aria-label={placeholder} /></div>;
}

// A list that turns into cards on a phone. cols: [{ head, cell(row), num?, main? }].
export function List({ cols, rows, keyOf = r => r.id, empty, onOpen }) {
  if (!rows.length) return <p className="hint adm-none">{empty}</p>;
  return (
    <div className="table-wrap flat">
      <table className="grid adm-table">
        <thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.head}</th>)}</tr></thead>
        <tbody>{rows.map(r => (
          <tr key={keyOf(r)} className={onOpen ? 'click-row' : ''} onClick={onOpen ? e => { if (!e.target.closest('a, button, select, input') && !String(window.getSelection())) onOpen(r); } : undefined}>
            {cols.map((c, i) => <td key={i} data-label={c.main ? undefined : c.head} className={(c.num ? 'num ' : '') + (c.main ? 'main-cell ' : '') + (c.last ? 'last-cell' : '')}>{c.cell(r)}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

// ---------- people and companies ----------
export const PersonCell = ({ p }) => <Link className="adm-who" href={`/admin/contacts/${p.id}`}><Avatar name={p.name} size="sm" /><span><strong>{p.name}</strong><small>{p.email}</small></span></Link>;
export const CompanyLink = ({ id, name, children }) => (id ? <Link className="adm-co" href={`/admin/companies/${id}`}><strong>{name}</strong>{children && <small>{children}</small>}</Link> : <span className="adm-co"><strong>{name}</strong>{children && <small>{children}</small>}</span>);

const STATE_TONE = { plan: 'ok', trial: 'badge-brand', ended: 'badge-amber', blocked: 'badge-red', waiting: 'muted' };
export const StateBadge = ({ state, plan }) => <span className={'badge ' + STATE_TONE[state]}>{state === 'plan' ? planLabel(plan) : STATES[state]}</span>;

// Call, WhatsApp and email, whichever we have.
export function Reach({ name, phone, email, big = false }) {
  const first = String(name ?? '').split(' ')[0];
  const items = [
    phone && ['tel:' + phone, 'phone', 'Call'],
    phone && [`https://wa.me/${intlNumber(phone)}?text=${encodeURIComponent(`Hello ${first}, this is TAG CRM. `)}`, 'whatsapp', 'WhatsApp'],
    email && ['mailto:' + email, 'mail', 'Email'],
  ].filter(Boolean);
  return <span className={'adm-reach' + (big ? ' big' : '')}>{items.map(([href, icon, text]) => <a key={icon} className={big ? 'btn' : 'icon-btn'} href={href} {...(icon === 'whatsapp' ? { target: '_blank', rel: 'noopener noreferrer' } : {})} aria-label={big ? undefined : `${text} ${name}`} title={big ? undefined : text}><Icon name={icon} />{big && text}</a>)}</span>;
}

const PAID = { paid: ['ok', 'Paid'], created: ['badge-amber', 'Not finished'], failed: ['badge-red', 'Failed'] };
export const PaidBadge = ({ p }) => { const [tone, text] = PAID[p.status] ?? ['muted', p.status]; return <><span className={'badge ' + tone}>{text}</span>{p.test && <> <span className="badge muted">Test</span></>}</>; };
export const howPaid = p => (p.test ? 'Practice, no real money' : p.byHand ? `${p.reference || p.via || 'By hand'} (saved by you)` : [p.auto ? 'Auto-pay' : 'Online', /razorpay/.test(p.provider) ? 'Razorpay' : 'Cashfree', p.reference].filter(Boolean).join(' · '));

// Two columns: a name and its value.
export const Facts = ({ rows }) => <dl className="adm-facts">{rows.filter(Boolean).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;

// What happened, newest first. who: show who did it; where: show the company.
export function LogList({ items, empty, who = true, where = false }) {
  if (!items.length) return <p className="hint adm-none">{empty}</p>;
  return (
    <ul className="adm-rows adm-log">{items.map(i => (
      <li key={i.id}>
        <span className="adm-co"><strong>{i.label}</strong><small>{[who && (i.userName || 'TAG CRM'), where && i.company, i.detail].filter(Boolean).join(' · ')}</small></span>
        <time className="hint" dateTime={i.createdAt}>{dayShort(i.createdAt)}, {timeOf(i.createdAt)}</time>
      </li>
    ))}</ul>
  );
}

// ---------- doing something ----------
// const act = useAct(path, reload); act({ action: 'end' }) → true when it worked. Says how it went either way.
export function useAct(path, done) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (body, method = 'POST') => {
    setBusy(true);
    try { const r = await api(path, { method, body }); toast(r.message ?? 'Saved.'); await done?.(r); return true; }
    catch (e) { toast(e.message, true); return false; }
    finally { setBusy(false); }
  };
  return [act, busy];
}

// "Are you sure?" with what will happen in plain words. word: something they must type first.
export function Sure({ title, children, yes, danger = false, word, onYes, onClose, busy }) {
  const [typed, setTyped] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <form className="adm-form" onSubmit={e => { e.preventDefault(); onYes(typed); }}>
        <div className="adm-sure">{children}</div>
        {word && <Field label={<>Type <b>{word}</b> to go on</>}><input className="input" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoFocus /></Field>}
        <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={busy || (word && typed.trim() !== word.trim())}>{busy ? 'Please wait…' : yes}</button></div>
      </form>
    </Modal>
  );
}

// ---------- downloads ----------
// A phone's contacts file: open it on the phone and every number is saved with its company.
const v = text => String(text ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, ' ').replace(/([,;])/g, '\\$1');
export const vcards = contacts => contacts.filter(c => c.phone || c.email).map(c => [
  'BEGIN:VCARD', 'VERSION:3.0', `N:;${v(c.name)};;;`, `FN:${v(c.name)}`, c.company && `ORG:${v(c.company)}`, c.phone && `TEL;TYPE=CELL:+${intlNumber(c.phone)}`,
  c.email && `EMAIL;TYPE=INTERNET:${v(c.email)}`, `NOTE:${v(['TAG CRM', c.note].filter(Boolean).join(' · '))}`, 'CATEGORIES:TAG CRM', 'END:VCARD',
].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
export function save(name, type, text) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
