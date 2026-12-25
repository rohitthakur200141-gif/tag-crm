'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from './icons';
import { BULK, PLANS, PLAN_DAYS, TRIAL_DAYS, quote } from '@/lib/plans';
import { rupees } from './ui';
import ExpertServices, { ExpertForm } from './expert-services';

const Lines = ({ items }) => <ul>{items.map(f => <li key={f}><Icon name="check" />{f}</li>)}</ul>;

// Everything beyond the four main lines, in a drop-down under the button so the card stays short.
const AllFeatures = ({ plan }) => (
  <details className="plan-more">
    <summary><span className="closed">See all features</span><span className="opened">Show fewer features</span><Icon name="down" size={16} /></summary>
    {plan.more.map(([title, items]) => <div key={title}><h4>{title}</h4><Lines items={items} /></div>)}
  </details>
);

// trial: the buttons start the free trial with auto-pay (28-day plans only). autopay: the public page says the trial needs it.
// Plan picker. In the app, onChoose(plan, seats, period) starts checkout; on the public page, buttons link to sign-up.
export default function PlanCards({ onChoose, current, minSeats = 2, busy, company, person, trial = false, autopay = false }) {
  const [picked, setPeriod] = useState('month');
  const period = trial ? 'month' : picked;
  const [expert, setExpert] = useState(false);
  const [seats, setSeats] = useState(Math.max(minSeats, 3));
  useEffect(() => { setSeats(s => Math.max(s, minSeats)); }, [minSeats]); // never offer fewer seats than current users
  const team = PLANS.team;
  const setSeatCount = n => setSeats(Math.min(team.maxSeats, Math.max(Math.max(team.minSeats, minSeats), Math.round(Number(n) || 0))));

  const button = (plan, count) => {
    const isCurrent = current?.plan === plan.id && current?.active;
    const label = trial ? `Start ${TRIAL_DAYS}-day free trial` : isCurrent ? 'Renew / change' : `Choose ${plan.name}`;
    if (!onChoose) return <Link href="/signup" className={'btn btn-lg btn-block ' + (plan.popular ? 'btn-primary' : 'btn-dark')}>Start {TRIAL_DAYS}-day free trial</Link>;
    return (
      <button className={'btn btn-lg btn-block ' + (plan.popular ? 'btn-primary' : 'btn-dark')} disabled={busy} onClick={() => onChoose(plan.id, count, period)}>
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
              <AllFeatures plan={plan} />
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
          <button className="btn btn-lg btn-block btn-dark" onClick={() => setExpert(true)}><Icon name="calendar" />Schedule an appointment</button>
          <p className="hint" style={{ marginTop: 10, textAlign: 'center' }}>Talk to our expert. We’ll call to confirm the time.</p>
          <AllFeatures plan={PLANS.business} />
        </div>
      </div>
      <ExpertServices company={company} person={person} />
      {expert && <ExpertForm service="Premium plan" company={company} person={person} onClose={() => setExpert(false)} />}
    </>
  );
}
