'use client';
import { useState } from 'react';
import { Modal } from '../../../components/ui';
import { PAID_BY } from '@/lib/admin-kinds';
import { PLANS, periodText, quote } from '@/lib/plans';
import { Field, dayOf, planLabel, todayKey } from '../../parts';

// The windows that change a company's plan. The server checks everything again.
const plusDays = (day, by) => new Date(Date.parse(day) + by * 864e5).toISOString().slice(0, 10);
const Buttons = ({ onClose, busy, yes, danger, off }) => <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={busy || off}>{busy ? 'Please wait…' : yes}</button></div>;
const Pills = ({ value, onChange, options, label }) => <div className="segmented small adm-chips" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{text}</button>)}</div>;

export function AddDays({ c, act, busy, onClose }) {
  const [days, setDays] = useState(7);
  const from = Math.max(Date.now(), new Date(c.ends).getTime());
  return (
    <Modal title="Add days" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'extend', days })) onClose(); }}>
        <Pills label="Days" value={Number(days)} onChange={setDays} options={[[3, '3 days'], [7, '7 days'], [14, '14 days'], [28, '28 days']]} />
        <Field label="Or type the number of days"><input className="input" type="number" min={1} max={366} required value={days} onChange={e => setDays(e.target.value)} /></Field>
        <p className="hint">{planLabel(c.plan)} for {c.name} then runs until <b>{days >= 1 ? dayOf(from + days * 864e5) : '…'}</b>. No payment is noted.</p>
        <Buttons onClose={onClose} busy={busy} yes="Add the days" />
      </form>
    </Modal>
  );
}

export function ChangePlan({ c, act, busy, onClose }) {
  const today = todayKey(), left = new Date(c.ends) > new Date() ? new Date(c.ends).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : plusDays(today, 28);
  const [f, setF] = useState({ plan: c.plan, seats: Math.max(c.seats, c.people), until: left });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  return (
    <Modal title="Change plan" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'plan', ...f })) onClose(); }}>
        <Field label="Plan"><select className="select" value={f.plan} onChange={e => set('plan', e.target.value)}><option value="trial">Free trial</option>{Object.values(PLANS).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {f.plan !== 'calling' && <Field label="Number of users"><input className="input" type="number" min={Math.max(1, c.people)} max={500} required value={f.seats} onChange={e => set('seats', e.target.value)} /></Field>}
        <Field label="Last day of the plan"><input className="input" type="date" min={today} required value={f.until} onChange={e => set('until', e.target.value)} /></Field>
        <p className="hint">This changes what they can use, without noting a payment. If they paid you, use “Save a payment” instead.</p>
        <Buttons onClose={onClose} busy={busy} yes="Save the plan" />
      </form>
    </Modal>
  );
}

// Money that came by bank transfer, UPI, cash or cheque. key: made when the window opens, so a double tap counts once.
export function SavePayment({ c, act, busy, onClose }) {
  const [key] = useState(() => crypto.randomUUID());
  const [f, setF] = useState(() => ({ plan: c.plan !== 'trial' ? c.plan : c.people > 1 ? 'team' : 'calling', seats: Math.max(2, c.seats, c.people), period: 'month', how: PAID_BY[0], reference: '', day: todayKey() }));
  const [typed, setTyped] = useState(null); // the amount, once someone changes it by hand
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const price = quote(f.plan, f.seats, f.period)?.rupees ?? '', amount = typed ?? price;
  return (
    <Modal title="Save a payment" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'payment', ...f, amount, key })) onClose(); }}>
        <p className="hint adm-lead">For money that reached you by UPI, bank, cash or cheque. The plan starts at once, and we email them a receipt.</p>
        <div className="field-grid">
          <Field label="Plan"><select className="select" value={f.plan} onChange={e => set('plan', e.target.value)}>{Object.values(PLANS).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="For how long"><select className="select" value={f.period} onChange={e => set('period', e.target.value)}><option value="month">{periodText('month')}</option><option value="year">{periodText('year')}</option></select></Field>
          {f.plan !== 'calling' && <Field label="Number of users"><input className="input" type="number" min={Math.max(1, c.people)} max={500} required value={f.seats} onChange={e => set('seats', e.target.value)} /></Field>}
          <Field label="Amount received (₹)"><input className="input" type="number" min={1} max={5000000} step="any" required value={amount} onChange={e => setTyped(e.target.value)} /></Field>
          <Field label="How they paid"><select className="select" value={f.how} onChange={e => set('how', e.target.value)}>{PAID_BY.map(p => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Day you received it"><input className="input" type="date" max={todayKey()} required value={f.day} onChange={e => set('day', e.target.value)} /></Field>
        </div>
        <Field label="Reference (if you have one)"><input className="input" maxLength={80} value={f.reference} onChange={e => set('reference', e.target.value)} placeholder="UPI or bank number" /></Field>
        {price !== '' && Number(amount) !== price && <p className="hint">The usual price is ₹{price.toLocaleString('en-IN')}.</p>}
        <Buttons onClose={onClose} busy={busy} yes="Save the payment" />
      </form>
    </Modal>
  );
}

export function Block({ c, act, busy, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title="Block this company?" onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ action: 'block', reason })) onClose(); }}>
        <div className="adm-sure"><p>Everyone at <b>{c.name}</b> is signed out now and can’t sign in. Their customer pages close and nothing is sent for them. Nothing is deleted, and you can open it again.{c.autopay && ' Auto-pay is cancelled too, so no more money is taken.'}</p></div>
        <Field label="Why? (only you see this)"><input className="input" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
        <Buttons onClose={onClose} busy={busy} yes="Block" danger />
      </form>
    </Modal>
  );
}
