'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Icon from './icons';
import { BULK, PLANS, PLAN_DAYS, TRIAL_DAYS, quote } from '@/lib/plans';
import { rupees } from './ui';
import ExpertServices, { ExpertForm } from './expert-services';

const Lines = ({ items }) => <ul>{items.map(f => <li key={f}><Icon name="check" />{f}</li>)}</ul>;

const TONE = { calling: 'teal', team: 'blue', business: 'gold' };
const priceOf = plan => plan.price ? `${rupees(plan.price)} / user / ${PLAN_DAYS} days` : 'Priced for what you need';

// Every feature of a plan in a small window, so the cards stay short. A laptop shows all groups side by side; a phone shows
// one group at a time (the coloured buttons change it), so there is next to nothing to scroll. Closes with the cross, Esc or a tap outside.
function FeaturesWindow({ start, onClose }) {
  const box = useRef(null);
  const [id, setId] = useState(start);
  const [open, setOpen] = useState(0);
  const plan = PLANS[id];
  const groups = [['Main features', 'spark', TONE[id], plan.features], ...plan.more];
  const show = next => { setId(next); setOpen(0); };
  useEffect(() => { if (!box.current.open) box.current.showModal(); box.current.firstChild.focus({ preventScroll: true }); }, []); // the window itself, not the cross: no ring around it
  return createPortal(
    <dialog ref={box} className="feat" aria-labelledby="feat-title" onClose={onClose} onClick={e => e.target === box.current && box.current.close()}>
      <div className="feat-box" tabIndex={-1}>
        <button type="button" className="icon-btn feat-close t-red" aria-label="Close" onClick={() => box.current.close()}><Icon name="x" /></button>
        <header>
          <h2 id="feat-title">All features</h2>
          <div className="feat-plans" role="group" aria-label="Plan">
            {Object.values(PLANS).map(p => <button type="button" key={p.id} className={'btn btn-sm t-' + TONE[p.id] + (p.id === id ? ' full' : '')} aria-pressed={p.id === id} onClick={() => show(p.id)}>{p.name}</button>)}
          </div>
          <p><b>{plan.name}</b> · {priceOf(plan)}</p>
        </header>
        <div className="feat-tabs" role="group" aria-label="Kind of feature">
          {groups.map(([title, icon, tone], i) => <button type="button" key={title} className={'btn btn-sm t-' + tone + (i === open ? ' full' : '')} aria-pressed={i === open} onClick={() => setOpen(i)}><Icon name={icon} />{i ? title : 'Main'}</button>)}
        </div>
        <div className="feat-groups" key={id} style={{ '--cols': Math.min(3, groups.length) }}>
          {groups.map(([title, icon, tone, items], i) => (
            <section key={title} className={'feat-group t-' + tone + (i === open ? ' open' : '')}>
              <h3><span className="feat-orb"><Icon name={icon} /></span>{title}</h3>
              <ul>{items.map(line => {
                const inside = Object.values(PLANS).find(p => line === `Everything in ${p.name}`);
                return <li key={line}><Icon name="check" />{inside ? <button type="button" className="link-btn" onClick={() => show(inside.id)}>{line}</button> : line}</li>;
              })}</ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>, document.body);
}

// trial: the buttons start the free trial with auto-pay (28-day plans only). autopay: the public page says the trial needs it.
// Plan picker. In the app, onChoose(plan, seats, period) starts checkout; on the public page, buttons link to sign-up.
export default function PlanCards({ onChoose, current, minSeats = 2, busy, company, person, trial = false, autopay = false }) {
  const [picked, setPeriod] = useState('month');
  const period = trial ? 'month' : picked;
  const [expert, setExpert] = useState(false);
  const [features, setFeatures] = useState(null); // the plan whose features window is open
  const [seats, setSeats] = useState(Math.max(minSeats, 3));
  useEffect(() => { setSeats(s => Math.max(s, minSeats)); }, [minSeats]); // never offer fewer seats than current users
  const team = PLANS.team;
  const setSeatCount = n => setSeats(Math.min(team.maxSeats, Math.max(Math.max(team.minSeats, minSeats), Math.round(Number(n) || 0))));

  const allFeatures = plan => <button type="button" className={'btn btn-ghost btn-block plan-all t-' + TONE[plan.id]} aria-haspopup="dialog" onClick={() => setFeatures(plan.id)}><Icon name="list" />See all features</button>;
  const button = (plan, count) => {
    const isCurrent = current?.plan === plan.id && current?.active;
    const label = trial ? `Start ${TRIAL_DAYS}-day free trial` : isCurrent ? 'Renew / change' : `Choose ${plan.name}`;
    const look = 'btn btn-lg btn-block full t-' + TONE[plan.id];
    if (!onChoose) return <Link href="/signup" className={look}>Start {TRIAL_DAYS}-day free trial</Link>;
    return (
      <button className={look} disabled={busy} onClick={() => onChoose(plan.id, count, period)}>
        {busy === plan.id ? <span className="spinner" /> : <Icon name="bolt" />}{label}
      </button>
    );
  };

  return (
    <>
      {!trial && <div className="billing-toggle">
        <div className="segmented">
          <button className={period === 'month' ? 'on' : ''} onClick={() => setPeriod('month')}>{PLAN_DAYS} days</button>
          <button className={period === 'year' ? 'on' : ''} onClick={() => setPeriod('year')}>Yearly <span className="save-tag">Save up to 20%</span></button>
        </div>
      </div>}
      <div className="plans">
        {[PLANS.calling, PLANS.team].map(plan => {
          const count = plan.perUser ? seats : 1;
          const q = quote(plan.id, count, period);
          const perUserMonth = plan.perUser && q.discountPercent ? Math.round(q.perMonth * (1 - q.discountPercent / 100)) : q.perMonth;
          return (
            <div key={plan.id} className={'plan' + (plan.popular ? ' popular' : '')}>
              {plan.popular && <span className="badge badge-dark ribbon"><Icon name="spark" size={12} />Most popular</span>}
              {current?.plan === plan.id && current?.active && <span className="badge badge-brand ribbon" style={plan.popular ? { left: 'auto', right: 26 } : undefined}>Your plan</span>}
              <h3>{plan.name}</h3>
              <p className="tagline">{plan.tagline}</p>
              <div className="price">
                {perUserMonth !== plan.price && <s className="was">{rupees(plan.price)}</s>}
                <b>{rupees(perUserMonth)}</b><small>/ user / {period === 'year' ? 'month' : `${PLAN_DAYS} days`}</small>
              </div>
              <div className="sub">
                {period === 'year' ? `${rupees(q.rupees)} billed once a year` : plan.perUser ? `${rupees(q.rupees)} every ${PLAN_DAYS} days for ${count} users` : `1 user · ${PLAN_DAYS} days`}
              </div>
              {plan.perUser && (
                <div className="seats">
                  <span className="hint">Users</span>
                  <div className="stepper">
                    <button aria-label="Fewer users" onClick={() => setSeatCount(seats - 1)}>−</button>
                    <input aria-label="Number of users" inputMode="numeric" value={seats} onChange={e => setSeatCount(e.target.value)} />
                    <button aria-label="More users" onClick={() => setSeatCount(seats + 1)}>+</button>
                  </div>
                  <span className={'deal-note' + (q.discountPercent ? ' on' : '')}>
                    {q.discountPercent
                      ? `${q.discountPercent}% off · you save ${rupees(q.discountRupees)}`
                      : `Add ${BULK.minSeats - count} more for ${BULK.percent}% off`}
                  </span>
                </div>
              )}
              <Lines items={plan.features} />
              {button(plan, count)}
              {(trial || (autopay && !onChoose)) && <p className="hint" style={{ marginTop: 10, textAlign: 'center' }}>Set up auto-pay, pay nothing today. Cancel anytime. We’ll remind you before the trial ends.</p>}
              {allFeatures(plan)}
            </div>
          );
        })}
        <div className="plan dark">
          <span className="badge badge-dark ribbon"><Icon name="spark" size={12} />Made for you</span>
          <h3>{PLANS.business.name}</h3>
          <p className="tagline">{PLANS.business.tagline}</p>
          <div className="price"><b>Custom</b></div>
          <div className="sub">Built on request, priced for what you need</div>
          <Lines items={PLANS.business.features} />
          <button className="btn btn-lg btn-block full t-gold" onClick={() => setExpert(true)}><Icon name="calendar" />Schedule an appointment</button>
          <p className="hint" style={{ marginTop: 10, textAlign: 'center' }}>Talk to our expert. We’ll call to confirm the time.</p>
          {allFeatures(PLANS.business)}
        </div>
      </div>
      <ExpertServices company={company} person={person} />
      {features && <FeaturesWindow start={features} onClose={() => setFeatures(null)} />}
      {expert && <ExpertForm service="Premium plan" company={company} person={person} onClose={() => setExpert(false)} />}
    </>
  );
}
