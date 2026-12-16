'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../../components/icons';
import { Empty, api, useToast } from '../../../components/ui';
import { LeadPicker, todayISO } from '../../deal-editor';
import { money, parseMoney } from '@/lib/deals';
import { PAYMENT_MODES } from '@/lib/invoicing';
import { PLAN_TEMPLATES, PRICE_PARTS, bookingTotals, planRows, unitName } from '@/lib/realty-kinds';

const full = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const blankBuyer = () => ({ name: '', relation: '', phone: '', email: '', pan: '', address: '' });

// Booking form: buyer(s), unit, price breakdown with GST, payment plan (saved as the deal's instalments),
// booking amount received (gets a receipt), channel partner commission. Makes the booking PDF.
export default function BookingForm() {
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [unit, setUnit] = useState(undefined);
  const [lead, setLead] = useState(null);
  const [deals, setDeals] = useState([]);
  const [dealId, setDealId] = useState('');
  const [partners, setPartners] = useState([]);
  const [buyers, setBuyers] = useState([blankBuyer()]);
  const [price, setPrice] = useState({ basic: '', plc: '', parking: '', club: '', other: '', otherLabel: '', gstPct: '5', stampPct: '6', registration: '' });
  const [date, setDate] = useState(todayISO());
  const [template, setTemplate] = useState('clp');
  const [plan, setPlan] = useState([]);
  const [token, setToken] = useState({ amount: '', mode: 'UPI', ref: '' });
  const [partner, setPartner] = useState({ id: '', pct: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = params.get('unit');
    if (!id) { setUnit(null); return; }
    api(`/api/units/${id}`).then(d => { setUnit(d.unit); setPrice(p => ({ ...p, basic: d.unit.price ? String(d.unit.price) : '' })); }).catch(() => setUnit(null));
    api('/api/partners').then(d => setPartners(d.partners.filter(p => p.active !== false))).catch(() => {});
    const leadId = params.get('lead');
    if (leadId) api(`/api/leads/${leadId}`).then(d => setLead(d.lead)).catch(() => {});
  }, [params]);

  // A chosen lead fills in the first buyer, its open deal and its partner.
  useEffect(() => {
    if (!lead) { setDeals([]); setDealId(''); return; }
    setBuyers(b => [{ ...b[0], name: b[0].name || lead.name, phone: b[0].phone || lead.phone, email: b[0].email || lead.email || '' }, ...b.slice(1)]);
    api(`/api/deals?leadId=${lead.id}`).then(d => { const open = d.deals.filter(x => x.status === 'open'); setDeals(open); setDealId(open[0]?.id ?? ''); }).catch(() => {});
    api(`/api/leads/${lead.id}/realty`).then(d => { if (d.partnerId) setPartner(p => (p.id ? p : { id: d.partnerId, pct: '' })); }).catch(() => {});
  }, [lead]);

  const priceNums = useMemo(() => Object.fromEntries(Object.entries(price).map(([k, v]) => [k, k === 'otherLabel' ? v : k.endsWith('Pct') ? Number(v) || 0 : parseMoney(v) ?? 0])), [price]);
  const totals = bookingTotals(priceNums);
  useEffect(() => { if (template !== 'custom') setPlan(planRows(template, totals.total, date)); }, [template, totals.total, date]);
  const planned = plan.reduce((a, r) => a + (parseMoney(r.amount) ?? 0), 0);
  const off = Math.round(totals.total - planned);
  const chosenPartner = partners.find(p => p.id === partner.id);
  const pct = partner.pct === '' ? chosenPartner?.commissionPct ?? 0 : Number(partner.pct) || 0;

  const setB = (i, k, v) => setBuyers(b => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setRow = (i, k, v) => { setTemplate('custom'); setPlan(p => p.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };

  async function submit(e) {
    e.preventDefault();
    if (!lead) return toast('Choose the buyer’s lead first.', true);
    setBusy(true);
    try {
      const r = await api('/api/bookings', { method: 'POST', body: {
        unitId: unit.id, leadId: lead.id, dealId: dealId || undefined, bookingDate: date, buyers, price,
        plan: plan.map(p => ({ ...p, amount: parseMoney(p.amount) ?? 0 })), tokenAmount: token.amount || 0, tokenMode: token.mode, tokenRef: token.ref,
        partnerId: partner.id || undefined, commissionPct: pct, notes,
      } });
      toast(`Booked · ${r.booking.number}`);
      router.push(`/deals/${r.booking.dealId}?tab=payments`);
    } catch (err) { toast(err.message, true); setBusy(false); }
  }

  if (unit === undefined) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>;
  if (!unit) return <div className="card"><Empty icon="building" title="Choose a unit first" action={<Link className="btn btn-primary" href="/inventory">Open inventory</Link>}>Open the inventory, tap an available unit and choose Book.</Empty></div>;
  const free = unit.status === 'available' || (unit.status === 'hold' && unit.holdLeadId === lead?.id);
  return (
    <form method="post" onSubmit={submit}>
      <div className="page-head">
        <div><div className="eyebrow"><Link href={`/inventory?project=${unit.projectId}`}>Inventory</Link></div><h1>Book {unitName(unit)}</h1>
          <p>{[unit.projectName, unit.kind, unit.carpet && `${unit.carpet.toLocaleString('en-IN')} sq ft`, unit.facing && `${unit.facing} facing`, `floor ${unit.floor === 0 ? 'G' : unit.floor}`].filter(Boolean).join(' · ')}</p></div>
      </div>
      {!free && <div className="notice danger"><Icon name="alert" /><div className="grow">{unit.status === 'hold' ? `This unit is on hold for ${unit.holdLeadName}. Book it for them, or ask ${unit.holdByName ?? 'whoever held it'} to release it.` : 'This unit is not available any more.'}</div></div>}
      <div className="stack book-form">
        <section className="card">
          <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>Buyer</h2><span className="hint">As it should appear on the agreement.</span></div></div>
          <div className="card-pad">
            <div className="field"><span className="label">Lead</span><LeadPicker lead={lead} onPick={setLead} /></div>
            {deals.length > 0 && <div className="field"><label className="label" htmlFor="bk-deal">Deal</label>
              <select id="bk-deal" className="select" value={dealId} onChange={e => setDealId(e.target.value)}>{deals.map(d => <option key={d.id} value={d.id}>Use “{d.title}” ({money(d.value, true)})</option>)}<option value="">Make a new deal</option></select></div>}
            {buyers.map((b, i) => (
              <div key={i} className="buyer-box">
                <div className="buyer-head"><strong>{i === 0 ? 'First buyer' : `Co-applicant ${i}`}</strong>{i > 0 && <button type="button" className="icon-btn small" onClick={() => setBuyers(x => x.filter((_, j) => j !== i))} aria-label="Remove co-applicant"><Icon name="x" size={14} /></button>}</div>
                <div className="form-grid">
                  <div className="field"><label className="label" htmlFor={`b${i}-name`}>Full name</label><input id={`b${i}-name`} className="input" value={b.name} maxLength={120} onChange={e => setB(i, 'name', e.target.value)} required={i === 0} /></div>
                  {i > 0 ? <div className="field"><label className="label" htmlFor={`b${i}-rel`}>Relation to first buyer</label><input id={`b${i}-rel`} className="input" value={b.relation} maxLength={40} onChange={e => setB(i, 'relation', e.target.value)} placeholder="e.g. Wife" /></div>
                    : <div className="field"><label className="label" htmlFor={`b${i}-pan`}>PAN</label><input id={`b${i}-pan`} className="input" value={b.pan} maxLength={10} onChange={e => setB(i, 'pan', e.target.value.toUpperCase())} placeholder="ABCDE1234F" /></div>}
                  <div className="field"><label className="label" htmlFor={`b${i}-phone`}>Phone</label><input id={`b${i}-phone`} className="input" value={b.phone} maxLength={30} onChange={e => setB(i, 'phone', e.target.value)} /></div>
                  <div className="field"><label className="label" htmlFor={`b${i}-email`}>Email</label><input id={`b${i}-email`} className="input" type="email" value={b.email} maxLength={160} onChange={e => setB(i, 'email', e.target.value)} /></div>
                  {i > 0 && <div className="field"><label className="label" htmlFor={`b${i}-pan`}>PAN</label><input id={`b${i}-pan`} className="input" value={b.pan} maxLength={10} onChange={e => setB(i, 'pan', e.target.value.toUpperCase())} placeholder="ABCDE1234F" /></div>}
                  <div className="full field"><label className="label" htmlFor={`b${i}-addr`}>Address</label><textarea id={`b${i}-addr`} className="textarea" rows={2} value={b.address} maxLength={400} onChange={e => setB(i, 'address', e.target.value)} /></div>
                </div>
              </div>
            ))}
            {buyers.length < 4 && <button type="button" className="btn btn-sm" onClick={() => setBuyers(b => [...b, blankBuyer()])}><Icon name="plus" />Add co-applicant</button>}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div className="head-ico"><Icon name="card" /></div><div className="grow"><h2>Price</h2><span className="hint">Type amounts like 85 lakh or 250000.</span></div></div>
          <div className="card-pad">
            <div className="form-grid">
              {PRICE_PARTS.map(([k, label]) => (
                <div className="field" key={k}><label className="label" htmlFor={`pr-${k}`}>{k === 'other' ? 'Other charges' : label}</label>
                  <input id={`pr-${k}`} className="input" inputMode="decimal" value={price[k]} onChange={e => setPrice(p => ({ ...p, [k]: e.target.value }))} placeholder={k === 'basic' ? 'Required' : '0'} />
                  {parseMoney(price[k]) === null && <small className="danger-text">Enter rupees, like 85 lakh.</small>}</div>
              ))}
              <div className="field"><label className="label" htmlFor="pr-ol">Other charges are for</label><input id="pr-ol" className="input" value={price.otherLabel} maxLength={60} onChange={e => setPrice(p => ({ ...p, otherLabel: e.target.value }))} placeholder="e.g. Maintenance deposit" /></div>
              <div className="field"><label className="label" htmlFor="pr-gst">GST %</label><select id="pr-gst" className="select" value={price.gstPct} onChange={e => setPrice(p => ({ ...p, gstPct: e.target.value }))}>
                <option value="5">5% (under construction)</option><option value="1">1% (affordable housing)</option><option value="0">None (ready to move in)</option><option value="12">12%</option><option value="18">18% (commercial)</option></select></div>
              <div className="field"><label className="label" htmlFor="pr-stamp">Stamp duty % (estimate)</label><input id="pr-stamp" className="input" inputMode="decimal" value={price.stampPct} onChange={e => setPrice(p => ({ ...p, stampPct: e.target.value }))} /></div>
              <div className="field"><label className="label" htmlFor="pr-reg">Registration (estimate)</label><input id="pr-reg" className="input" inputMode="decimal" value={price.registration} onChange={e => setPrice(p => ({ ...p, registration: e.target.value }))} placeholder="e.g. 30000" /></div>
            </div>
            <dl className="book-totals">
              <div><dt>Agreement value</dt><dd>{full(totals.agreement)}</dd></div>
              <div><dt>GST {totals.gstPct}%</dt><dd>{full(totals.gst)}</dd></div>
              <div className="grand"><dt>Total payable to you</dt><dd>{full(totals.total)}</dd></div>
              {totals.government > 0 && <div className="muted"><dt>Stamp duty + registration (paid to the government, estimate)</dt><dd>{full(totals.government)}</dd></div>}
            </dl>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div className="grow"><h2>Payment plan</h2><span className="hint">Saved as the deal’s instalments, with due-date reminders.</span></div></div>
          <div className="card-pad">
            <div className="field"><label className="label" htmlFor="bk-date">Booking date</label><input id="bk-date" className="input" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ maxWidth: 200 }} /></div>
            <div className="chips-row">{PLAN_TEMPLATES.map(t => <button key={t.id} type="button" className={'chip' + (template === t.id ? ' on' : '')} onClick={() => setTemplate(t.id)}>{t.label}</button>)}
              <button type="button" className={'chip' + (template === 'custom' ? ' on' : '')} onClick={() => setTemplate('custom')}>Custom</button></div>
            <ul className="plan-rows">
              {plan.map((r, i) => (
                <li key={i}>
                  <input className="input" value={r.name} maxLength={80} onChange={e => setRow(i, 'name', e.target.value)} aria-label="Payment name" />
                  <input className="input" type="date" value={r.dueDate} onChange={e => setRow(i, 'dueDate', e.target.value)} aria-label="Due date" />
                  <input className="input num" inputMode="decimal" value={r.amount} onChange={e => setRow(i, 'amount', e.target.value)} aria-label="Amount" />
                  <small className="hint">{totals.total ? Math.round(((parseMoney(r.amount) ?? 0) / totals.total) * 1000) / 10 : 0}%</small>
                  <button type="button" className="icon-btn small" onClick={() => { setTemplate('custom'); setPlan(p => p.filter((_, j) => j !== i)); }} aria-label={`Remove ${r.name}`}><Icon name="x" size={14} /></button>
                </li>
              ))}
            </ul>
            <div className="row-gap">
              <button type="button" className="btn btn-sm" onClick={() => { setTemplate('custom'); setPlan(p => [...p, { name: `Payment ${p.length + 1}`, dueDate: date, amount: off > 0 ? String(off) : '' }]); }}><Icon name="plus" />Add a payment</button>
              <span className={'hint' + (Math.abs(off) > 1 ? ' danger-text' : '')}>{Math.abs(off) > 1 ? `Plan adds up to ${full(planned)}: ${off > 0 ? `${full(off)} short` : `${full(-off)} too much`}.` : `Adds up to ${full(planned)}.`}</span>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div className="head-ico"><Icon name="check" /></div><div className="grow"><h2>Booking amount received</h2><span className="hint">Recorded against the first payment, with a numbered receipt. Leave empty if nothing was paid yet.</span></div></div>
          <div className="card-pad form-grid">
            <div className="field"><label className="label" htmlFor="tk-amt">Amount</label><input id="tk-amt" className="input" inputMode="decimal" value={token.amount} onChange={e => setToken(t => ({ ...t, amount: e.target.value }))} placeholder={plan[0] ? String(plan[0].amount) : ''} /></div>
            <div className="field"><label className="label" htmlFor="tk-mode">Paid by</label><select id="tk-mode" className="select" value={token.mode} onChange={e => setToken(t => ({ ...t, mode: e.target.value }))}>{PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}</select></div>
            <div className="full field"><label className="label" htmlFor="tk-ref">Cheque / UTR number</label><input id="tk-ref" className="input" value={token.ref} maxLength={80} onChange={e => setToken(t => ({ ...t, ref: e.target.value }))} /></div>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div className="head-ico"><Icon name="briefcase" /></div><div className="grow"><h2>Channel partner</h2><span className="hint">If a broker brought this buyer. Commission is on the agreement value (before GST).</span></div></div>
          <div className="card-pad form-grid">
            <div className="field"><label className="label" htmlFor="cp">Partner</label><select id="cp" className="select" value={partner.id} onChange={e => setPartner({ id: e.target.value, pct: '' })}>
              <option value="">No partner (direct)</option>{partners.map(p => <option key={p.id} value={p.id}>{p.name}{p.firm ? ` · ${p.firm}` : ''}</option>)}</select></div>
            {partner.id && <div className="field"><label className="label" htmlFor="cp-pct">Commission %</label><input id="cp-pct" className="input" inputMode="decimal" value={partner.pct === '' ? String(chosenPartner?.commissionPct ?? '') : partner.pct} onChange={e => setPartner(p => ({ ...p, pct: e.target.value }))} />
              <small className="hint">{full(Math.round(totals.agreement * pct / 100))}</small></div>}
          </div>
        </section>

        <section className="card card-pad">
          <label className="label" htmlFor="bk-notes">Notes and special terms (printed on the form)</label>
          <textarea id="bk-notes" className="textarea" rows={3} value={notes} maxLength={2000} onChange={e => setNotes(e.target.value)} placeholder="e.g. Modular kitchen included. Possession by Dec 2028." />
        </section>

        <div className="save-bar">
          <button className="btn btn-primary btn-lg" disabled={busy || !free || !lead || Math.abs(off) > 1 || !(totals.agreement > 0)}>{busy ? <span className="spinner" /> : <Icon name="check" />}Book {unitName(unit)} for {full(totals.total)}</button>
          <span className="hint">The unit is marked booked, the deal is won, and the booking form PDF is ready on the deal.</span>
        </div>
      </div>
    </form>
  );
}
