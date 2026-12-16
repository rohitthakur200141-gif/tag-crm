'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { Modal, api, leadsOthers, useSession, useToast } from '../components/ui';
import { dealSetupOf, money, parseMoney } from '@/lib/deals';

export const WON = '#15803d', LOST = '#be123c';
export const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const dateText = iso => (iso ? new Date(iso + (iso.length === 10 ? 'T00:00' : '')).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Loads things the deal form picks from, once per page.
let cache = {};
async function loadOnce(key, path, pick) {
  if (!cache[key]) cache[key] = api(path).then(pick).catch(e => { cache[key] = null; throw e; });
  return cache[key];
}
export const forgetPickers = () => { cache = {}; };

export function DealStatus({ deal, stages }) {
  if (deal.status === 'won') return <span className="pill" style={{ color: WON, background: WON + '17' }}><Icon name="check" size={12} />Won</span>;
  if (deal.status === 'lost') return <span className="pill" style={{ color: LOST, background: LOST + '14' }}>Lost{deal.lostReason ? ' · ' + deal.lostReason : ''}</span>;
  const chance = stages?.find(s => s.name === deal.stage)?.chance;
  return <span className="pill deal-stage-pill">{deal.stage}{chance !== undefined ? ` · ${chance}%` : ''}</span>;
}

// Add or edit a deal. `deal` is an existing deal, or a draft like { leadId, leadName, accountName }.
export function DealEditor({ deal, onClose, onSaved, onDeleted, startLost = false }) {
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const { stages, reasons } = dealSetupOf(user);
  const editing = Boolean(deal?.id);
  const [form, setForm] = useState(() => ({
    title: deal?.title ?? (deal?.accountName || deal?.leadName || ''),
    value: deal?.value ? String(deal.value) : '',
    cost: deal?.cost ? String(deal.cost) : '',
    stage: deal?.status === 'open' || !editing ? (stages.some(s => s.name === deal?.stage) ? deal.stage : stages[0].name) : deal.stage,
    expectedClose: deal?.expectedClose ?? '',
    accountName: deal?.accountName ?? '',
    ownerId: deal?.ownerId ?? '',
  }));
  const [lead, setLead] = useState(deal?.leadId ? { id: deal.leadId, name: deal.leadName, phone: deal.leadPhone } : null);
  const [accounts, setAccounts] = useState([]);
  const [team, setTeam] = useState([]);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(startLost ? 'lost' : null); // 'lost' while choosing a reason
  const [reason, setReason] = useState(deal?.lostReason ?? '');
  const [note, setNote] = useState(deal?.lostNote ?? '');
  const [askDelete, setAskDelete] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    loadOnce('accounts', '/api/accounts', d => d.accounts.map(a => a.name)).then(setAccounts).catch(() => {});
    if (admin && user.access.features.team) loadOnce('team', '/api/team', d => d.team).then(setTeam).catch(() => {});
  }, [admin, user.access.features.team]);

  const parsed = parseMoney(form.value);
  const parsedCost = parseMoney(form.cost);
  const canDelete = editing && (user.perms?.delete || deal.ownerId === user.id);

  async function send(extra = {}) {
    if (!form.title.trim()) { toast('Give the deal a name.', true); return; }
    if (parsed === null) { toast('Enter the value in rupees, like 250000 or 2.5 lakh.', true); return; }
    if (parsedCost === null) { toast('Enter the cost in rupees, like 50000 or 0.5 lakh.', true); return; }
    setBusy(true);
    const body = {
      title: form.title, value: parsed, cost: parsedCost, expectedClose: form.expectedClose || null, accountName: form.accountName,
      leadId: lead?.id ?? null, ...(admin && team.length > 1 && form.ownerId !== (deal?.ownerId ?? '') ? { ownerId: form.ownerId || null } : {}),
      ...(!editing || deal.status === 'open' || extra.status === 'open' ? { stage: form.stage } : {}),
      ...extra,
    };
    try {
      const r = editing ? await api(`/api/deals/${deal.id}`, { method: 'PATCH', body }) : await api('/api/deals', { method: 'POST', body });
      forgetPickers();
      const word = extra.status === 'won' ? 'Deal won 🎉' : extra.status === 'lost' ? 'Marked as lost' : extra.status === 'open' ? 'Deal reopened' : editing ? 'Deal saved' : 'Deal added';
      toast(word + (r.leadMoved ? ` · ${r.deal.leadName} moved to ${r.leadMoved}` : ''));
      onSaved?.(r.deal);
      onClose();
    } catch (e) { toast(e.message, true); setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await api(`/api/deals/${deal.id}`, { method: 'DELETE' }); toast('Deal deleted'); onDeleted?.(deal); onClose(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }

  if (askDelete) {
    return (
      <Modal title={`Delete “${deal.title}”?`} onClose={() => setAskDelete(false)}>
        <p className="hint">The deal is removed from the pipeline and from reports. Its lead and account stay. This can’t be undone.</p>
        <div className="row"><button className="btn" onClick={() => setAskDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={remove}><Icon name="trash" />Delete deal</button></div>
      </Modal>
    );
  }

  if (closing === 'lost') {
    return (
      <Modal title={startLost ? `Why was “${deal.title}” lost?` : 'Why was it lost?'} onClose={() => (startLost ? onClose() : setClosing(null))}>
        <p className="hint" style={{ marginTop: 0 }}>Reasons add up in the forecast, so you can see what loses deals most often.</p>
        <div className="reason-grid">
          {reasons.map(r => <button key={r} type="button" className={'reason' + (reason === r ? ' on' : '')} onClick={() => setReason(r)}>{r}</button>)}
        </div>
        <label className="label" htmlFor="lost-note" style={{ marginTop: 14 }}>Note <span className="opt">optional</span></label>
        <textarea id="lost-note" className="textarea" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Went with a cheaper plan" />
        <div className="row">
          <button className="btn" onClick={() => (startLost ? onClose() : setClosing(null))}>{startLost ? 'Cancel' : 'Back'}</button>
          <button className="btn btn-danger" disabled={!reason || busy} onClick={() => send({ status: 'lost', lostReason: reason, lostNote: note })}>Mark as lost</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={editing ? deal.title : 'Add a deal'} onClose={busy ? undefined : onClose} wide>
      {editing && <Link className="deal-page-link" href={`/deals/${deal.id}`}><Icon name="file" size={14} />Open deal page: quotes, invoices, payments, documents, support →</Link>}
      {editing && deal.status !== 'open' && (
        <div className={'notice ' + (deal.status === 'won' ? 'ok' : 'danger')} style={{ marginBottom: 14 }}>
          <Icon name={deal.status === 'won' ? 'check' : 'x'} />
          <div className="grow">{deal.status === 'won' ? 'Won' : 'Lost'}{deal.closedAt ? ` on ${dateText(deal.closedAt)}` : ''}{deal.lostReason ? `: ${deal.lostReason}` : ''}{deal.lostNote ? `. ${deal.lostNote}` : ''}</div>
          <button className="btn btn-sm" disabled={busy} onClick={() => send({ status: 'open' })}>Reopen</button>
        </div>
      )}
      <form method="post" onSubmit={e => { e.preventDefault(); send(); }}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="dl-title">Deal name</label>
            <input id="dl-title" className="input" value={form.title} maxLength={140} onChange={e => set('title', e.target.value)} placeholder="e.g. Zeta Labs, 50 seats" autoFocus={!editing} required /></div>
          <div className="field"><label className="label" htmlFor="dl-value">Value (₹)</label>
            <input id="dl-value" className="input" value={form.value} inputMode="decimal" onChange={e => set('value', e.target.value)} placeholder="e.g. 250000 or 2.5 lakh" />
            <small className={'hint' + (parsed === null ? ' bad' : '')}>{parsed === null ? 'Use a number, like 250000, 2.5 lakh or 1.2 cr' : form.value ? money(parsed) : ' '}</small></div>
          <div className="field"><label className="label" htmlFor="dl-cost">Cost (₹) <span className="opt">optional</span></label>
            <input id="dl-cost" className="input" value={form.cost} inputMode="decimal" onChange={e => set('cost', e.target.value)} placeholder="What this sale costs you" />
            <small className={'hint' + (parsedCost === null ? ' bad' : '')}>{parsedCost === null ? 'Use a number, like 50000 or 0.5 lakh'
              : parsed !== null && (parsed || parsedCost) ? `${parsed - parsedCost < 0 ? 'Loss' : 'Profit'} on this deal: ${money(Math.abs(parsed - parsedCost))}` : 'Purchase cost, commission paid out…'}</small></div>
          <div className="field"><label className="label" htmlFor="dl-close">Expected to close</label>
            <input id="dl-close" className="input" type="date" value={form.expectedClose} onChange={e => set('expectedClose', e.target.value)} /></div>
          {(!editing || deal.status === 'open') && (
            <div className="full field"><span className="label">Stage</span>
              <div className="stage-picker">
                {stages.map(s => <button key={s.name} type="button" className={form.stage === s.name ? 'on' : ''} onClick={() => set('stage', s.name)}>{s.name}<small>{s.chance}%</small></button>)}
              </div></div>
          )}
          <div className="field"><span className="label">Lead</span>
            <LeadPicker lead={lead} onPick={setLead} /></div>
          <div className="field"><label className="label" htmlFor="dl-acc">Account <span className="opt">company they buy for</span></label>
            <input id="dl-acc" className="input" list="dl-accounts" value={form.accountName} maxLength={120} onChange={e => set('accountName', e.target.value)} placeholder="Type to find or add" />
            <datalist id="dl-accounts">{accounts.map(a => <option key={a} value={a} />)}</datalist></div>
          {admin && team.length > 1 && (
            <div className="field"><label className="label" htmlFor="dl-owner">Owner</label>
              <select id="dl-owner" className="select" value={form.ownerId} onChange={e => set('ownerId', e.target.value)}>
                {!editing && <option value="">Whoever works the lead</option>}
                {editing && <option value="">No owner</option>}
                {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></div>
          )}
        </div>
        <div className="row deal-actions">
          {canDelete && <button type="button" className="icon-btn" onClick={() => setAskDelete(true)} aria-label="Delete deal" title="Delete deal"><Icon name="trash" /></button>}
          {editing && deal.status === 'open' && <>
            <button type="button" className="btn btn-won" disabled={busy} onClick={() => send({ status: 'won' })}><Icon name="check" />Won</button>
            <button type="button" className="btn btn-lost" disabled={busy} onClick={() => setClosing('lost')}>Lost</button>
          </>}
          {editing && deal.status === 'lost' && <button type="button" className="btn" onClick={() => setClosing('lost')}>Change reason</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" />}{editing ? 'Save' : 'Add deal'}</button>
        </div>
      </form>
    </Modal>
  );
}

// Search the leads you can see and pick one.
export function LeadPicker({ lead, onPick }) {
  const [q, setQ] = useState('');
  const [leads, setLeads] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && !leads) loadOnce('leads', '/api/leads?scope=all', d => d.leads).then(setLeads).catch(() => setLeads([])); }, [open, leads]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase(), digits = t.replace(/\D/g, '');
    if (!leads || !t) return [];
    return leads.filter(l => l.name.toLowerCase().includes(t) || (digits.length >= 3 && l.phone.replace(/\D/g, '').includes(digits))
      || (l.accountName ?? '').toLowerCase().includes(t)).slice(0, 6);
  }, [leads, q]);
  if (lead) {
    return (
      <div className="picked-lead">
        <span className="grow"><Link href={`/?lead=${lead.id}`}>{lead.name}</Link>{lead.phone && <small>{lead.phone}</small>}</span>
        <button type="button" className="icon-btn" onClick={() => onPick(null)} aria-label="Remove lead"><Icon name="x" /></button>
      </div>
    );
  }
  return (
    <div className="lead-search">
      <input className="input" value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true); }} placeholder="Search name or number" aria-label="Find a lead" />
      {open && q.trim() && (
        <div className="lead-hits">
          {leads === null ? <span className="hint">Loading…</span> : hits.length === 0 ? <span className="hint">No lead matches.</span>
            : hits.map(l => <button type="button" key={l.id} onClick={() => { onPick(l); setQ(''); setOpen(false); }}><strong>{l.name}</strong><small>{l.phone}{l.accountName ? ' · ' + l.accountName : ''}</small></button>)}
        </div>
      )}
    </div>
  );
}

// Deals section on the lead screen.
export function LeadDeals({ lead, canWork, onLeadChanged }) {
  const user = useSession();
  const { stages } = dealSetupOf(user);
  const [deals, setDeals] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = () => api(`/api/deals?leadId=${lead.id}`).then(d => setDeals(d.deals)).catch(() => setDeals([]));
  useEffect(() => { load(); }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (deals ?? []).filter(d => d.status === 'open');
  return (
    <div className="section">
      <div className="section-title"><Icon name="target" size={14} />Deals {deals?.length ? `(${deals.length})` : ''}
        {canWork && <button className="link-btn title-action" onClick={() => setEditing({ leadId: lead.id, leadName: lead.name, leadPhone: lead.phone, accountName: lead.accountName ?? '' })}><Icon name="plus" size={12} />Add deal</button>}
      </div>
      {deals === null ? <span className="spinner" style={{ color: 'var(--muted)' }} /> : deals.length === 0 ? (
        <p className="hint">No deal yet. When they’re ready to buy, add one with its value to track it on the pipeline.</p>
      ) : (
        <ul className="deal-mini">
          {deals.map(d => (
            <li key={d.id}><button onClick={() => setEditing(d)}>
              <span className="grow"><strong>{d.title}</strong><small>{d.expectedClose && d.status === 'open' ? `Close by ${dateText(d.expectedClose)}` : d.closedAt ? `Closed ${dateText(d.closedAt)}` : 'No close date'}</small></span>
              <b>{money(d.value, true)}</b><DealStatus deal={d} stages={stages} />
            </button></li>
          ))}
          {open.length > 1 && <li className="deal-sum">Open: <b>{money(open.reduce((a, d) => a + d.value, 0))}</b></li>}
        </ul>
      )}
      {editing && <DealEditor deal={editing} onClose={() => setEditing(null)} onSaved={d => { load(); if (d.status === 'won') onLeadChanged?.(); }} onDeleted={load} />}
    </div>
  );
}
