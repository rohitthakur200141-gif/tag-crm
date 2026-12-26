'use client';
import { useState } from 'react';
import Icon from './icons';
import { Modal, api } from './ui';
import { EXPERT_TIMES, PLAN_NAMES, SERVICES, SUPPORT_EMAIL } from '@/lib/plans';

const rupees = n => '₹' + n.toLocaleString('en-IN');
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Books a call with our expert (POST /api/expert, which emails us). `service`: what they pressed. `person`: signed-in details.
export function ExpertForm({ service, company = '', person, onClose }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const from = new Date(Date.now() + 864e5), to = new Date(Date.now() + 60 * 864e5);

  async function send(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setError('');
    try { await api('/api/expert', { method: 'POST', body: { ...f, company } }); setDone(true); }
    catch (x) { setError(x.message); }
    setBusy(false);
  }

  if (done) return (
    <Modal title="Request sent" onClose={onClose}>
      <p className="hint">Thank you. Our expert will call you to confirm the time.</p>
      <div className="row"><button className="btn btn-primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
  return (
    <Modal title="Schedule an appointment" onClose={() => { if (!busy) onClose(); }}>
      <p className="hint">Tell our expert what you need. We’ll call you to confirm the time and price.</p>
      <form onSubmit={send} style={{ marginTop: 14 }}>
        <div className="field-grid">
          <div className="field" style={{ gridColumn: '1 / -1' }}><label className="label" htmlFor="ex-service">What do you need?</label>
            <select id="ex-service" className="select" name="service" defaultValue={service}>
              {[`${PLAN_NAMES.business} plan`, ...SERVICES.map(s => s.name)].map(s => <option key={s}>{s}</option>)}
            </select></div>
          <div className="field"><label className="label" htmlFor="ex-name">Your name</label><input id="ex-name" className="input" name="name" autoComplete="name" maxLength={90} required defaultValue={person?.name} /></div>
          <div className="field"><label className="label" htmlFor="ex-phone">Mobile number</label><input id="ex-phone" className="input" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} required defaultValue={person?.phone ?? ''} placeholder="98765 43210" /></div>
          <div className="field"><label className="label" htmlFor="ex-day">Day</label><input id="ex-day" className="input" name="day" type="date" min={isoDay(from)} max={isoDay(to)} required /></div>
          <div className="field"><label className="label" htmlFor="ex-time">Time</label><select id="ex-time" className="select" name="time">{EXPERT_TIMES.map(x => <option key={x}>{x}</option>)}</select></div>
          <div className="field" style={{ gridColumn: '1 / -1' }}><label className="label" htmlFor="ex-msg">What should we build? (optional)</label><textarea id="ex-msg" className="textarea" name="message" rows={3} maxLength={1500} /></div>
        </div>
        <input type="hidden" name="email" value={person?.email ?? ''} />
        <input name="_hp" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
        {error && <div className="notice danger" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><div className="grow">{error}</div></div>}
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Not now</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="calendar" />}Schedule appointment</button>
        </div>
      </form>
    </Modal>
  );
}

// What our team builds for customers, each priced separately from the plans. Shown on Pricing, Plan & billing, Expert services,
// and in place of the Automations page until automation is switched on for the company (companies.automations_on, a switch in the admin panel).
export default function ExpertServices({ company = '', person }) {
  const [service, setService] = useState(null);
  return (
    <section className="card addon" aria-labelledby="addon-title">
      <div className="card-head"><div className="head-ico"><Icon name="bolt" /></div>
        <div className="grow"><h2 id="addon-title">Built for you by our experts</h2><span className="hint">Paid separately. Not included in any plan or the free trial.</span></div></div>
      <div className="addon-grid">
        {SERVICES.map(s => (
          <div key={s.id} className="addon-item">
            <h3><span className={`svc-ico ${s.id}`}><Icon name={s.icon} size={20} /></span>{s.name}</h3>
            <div className="addon-price">{s.from ? <><small>Starts from</small><b>{rupees(s.from)}</b> <small className="once">{s.monthly ? 'per month' : 'one-time'}</small></> : <><small>Depends on what you want</small><b>Custom quote</b></>}</div>
            <p>{s.blurb}</p>
            <button type="button" className="btn btn-block" onClick={() => setService(s.name)}><Icon name="calendar" />Talk to an expert</button>
          </div>
        ))}
      </div>
      <p className="hint addon-note">These are starting prices. Your final price depends on what you need. Or write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
      {service && <ExpertForm service={service} company={company} person={person} onClose={() => setService(null)} />}
    </section>
  );
}
