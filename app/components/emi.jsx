'use client';
import { useMemo, useState } from 'react';
import Icon from './icons';
import { SERIES } from './charts';
import { money, parseMoney } from '@/lib/deals';
import { emi, emiPlan, loanFor } from '@/lib/realty-kinds';
import { intlNumber } from '@/lib/placeholders';

// EMI calculator for a buyer: price, down payment, rate and years → monthly EMI, interest, totals,
// other tenures and rates side by side, what they can afford, and the loan year by year.
const TENURES = [5, 10, 15, 20, 25, 30];
const full = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export default function EmiCalculator({ price: startPrice, leadName, leadPhone, compact = false }) {
  const [form, setForm] = useState({
    price: startPrice ? String(Math.round(startPrice)) : '10000000', down: startPrice ? String(Math.round(startPrice * 0.2)) : '3100000', downMode: 'rs',
    rate: '8.5', years: 20, canPay: '', income: '', otherEmis: '',
  });
  const [showYears, setShowYears] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const price = parseMoney(form.price) ?? 0;
  const downInput = form.downMode === 'pct' ? (price * clamp(Number(form.down) || 0, 0, 100)) / 100 : parseMoney(form.down) ?? 0;
  const down = clamp(downInput, 0, price);
  const loan = Math.max(0, price - down);
  const rate = clamp(Number(form.rate) || 0, 0, 30);
  const years = clamp(Number(form.years) || 1, 1, 30);
  const plan = useMemo(() => emiPlan({ loan, rate, years }), [loan, rate, years]);
  const priceError = form.price && parseMoney(form.price) === null ? 'Enter the price like 1 Cr, 85 lakh or 8500000.' : '';
  const downError = form.downMode === 'rs' && form.down && parseMoney(form.down) === null ? 'Enter the down payment like 31 lakh.' : downInput > price ? 'The down payment is more than the price.' : '';

  // Affordability: from the EMI they can pay (or half their monthly income, minus other EMIs, as banks usually allow).
  const incomeEmi = form.income ? Math.max(0, (parseMoney(form.income) ?? 0) * 0.5 - (parseMoney(form.otherEmis) ?? 0)) : 0;
  const canPay = parseMoney(form.canPay) || incomeEmi;
  const afford = useMemo(() => {
    if (!(canPay > 0) || !(price > 0)) return null;
    const maxLoan = loanFor(canPay, rate, years * 12);
    const budget = maxLoan + down;
    const short = Math.max(0, price - budget);
    let yearsNeeded = null;
    for (let y = years; y <= 30; y++) if (emi(loan, rate, y * 12) <= canPay + 0.5) { yearsNeeded = y; break; }
    return { maxLoan, budget, short, downNeeded: Math.max(0, price - maxLoan), yearsNeeded };
  }, [canPay, price, rate, years, down, loan]);

  const principalShare = plan.totalPaid ? Math.round((loan / plan.totalPaid) * 100) : 100;
  const summary = [
    `EMI estimate${leadName ? ` for ${leadName}` : ''}`,
    `Property price: ${money(price)}`, `Down payment: ${money(down)}`, `Home loan: ${money(loan)}`,
    `Interest: ${rate}% a year for ${years} years`, ``, `Monthly EMI: ${full(plan.emi)}`,
    `Total interest: ${full(plan.totalInterest)}`, `Total paid to the bank: ${full(plan.totalPaid)}`, ``,
    `This is an estimate. The bank's final rate, fees and approval may differ.`,
  ].join('\n');
  const waLink = `https://wa.me/${leadPhone ? intlNumber(leadPhone) : ''}?text=${encodeURIComponent(summary)}`;

  return (
    <div className={'emi' + (compact ? ' compact' : '')}>
      <div className="emi-grid">
        <div className="emi-inputs">
          <div className="field"><label className="label" htmlFor="emi-price">Property price</label>
            <input id="emi-price" className="input" inputMode="decimal" value={form.price} onChange={e => set('price', e.target.value)} placeholder="e.g. 1 Cr or 85 lakh" />
            <small className="hint">{priceError || money(price, true)}</small></div>
          <div className="field">
            <div className="emi-label-row"><label className="label" htmlFor="emi-down">Down payment</label>
              <div className="segmented small" role="tablist" aria-label="Down payment in">
                {[['rs', '₹'], ['pct', '%']].map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={form.downMode === id} className={form.downMode === id ? 'on' : ''}
                  onClick={() => setForm(f => ({ ...f, downMode: id, down: id === 'pct' ? String(price ? Math.round((down / price) * 1000) / 10 : 20) : String(Math.round(down)) }))}>{l}</button>)}
              </div></div>
            <input id="emi-down" className="input" inputMode="decimal" value={form.down} onChange={e => set('down', e.target.value)} placeholder={form.downMode === 'pct' ? 'e.g. 20' : 'e.g. 31 lakh'} />
            <small className="hint">{downError || `${money(down, true)} · ${price ? Math.round((down / price) * 100) : 0}% of the price. Banks usually lend up to 75–90%.`}</small></div>
          <div className="field"><label className="label" htmlFor="emi-rate">Interest rate (% a year)</label>
            <div className="emi-slider"><input type="range" min="5" max="16" step="0.05" style={{ '--at': ((rate - 5) / 11) * 100 + '%' }} value={rate} onChange={e => set('rate', e.target.value)} aria-label="Interest rate slider" />
              <input id="emi-rate" className="input" inputMode="decimal" value={form.rate} onChange={e => set('rate', e.target.value)} /></div></div>
          <div className="field"><label className="label" htmlFor="emi-years">Loan tenure (years)</label>
            <div className="emi-slider"><input type="range" min="1" max="30" step="1" style={{ '--at': ((years - 1) / 29) * 100 + '%' }} value={years} onChange={e => set('years', e.target.value)} aria-label="Tenure slider" />
              <input id="emi-years" className="input" inputMode="numeric" value={form.years} onChange={e => set('years', e.target.value)} /></div></div>
        </div>

        <div className="emi-result">
          <small>Monthly EMI</small>
          <b className="emi-big">{full(plan.emi)}</b>
          <span className="hint">for {plan.months} months ({years} year{years === 1 ? '' : 's'}) at {rate}%</span>
          <dl className="emi-totals">
            <div><dt>Home loan</dt><dd>{full(loan)}</dd></div>
            <div><dt>Total interest</dt><dd>{full(plan.totalInterest)}</dd></div>
            <div><dt>Total paid to the bank</dt><dd>{full(plan.totalPaid)}</dd></div>
            <div className="grand"><dt>Full cost of the home</dt><dd>{full(down + plan.totalPaid)}</dd></div>
          </dl>
          {loan > 0 && (
            <div className="emi-share" aria-label={`Of everything paid to the bank, ${principalShare}% is the loan and ${100 - principalShare}% is interest`}>
              <div className="emi-bar"><span style={{ width: principalShare + '%', background: SERIES.blue }} /><span style={{ width: 100 - principalShare + '%', background: SERIES.orange }} /></div>
              <div className="emi-legend"><span><i style={{ background: SERIES.blue }} />Loan {principalShare}%</span><span><i style={{ background: SERIES.orange }} />Interest {100 - principalShare}%</span></div>
            </div>
          )}
          <div className="row-gap emi-actions">
            <a className="btn btn-sm btn-wa" href={waLink} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" />Send on WhatsApp</a>
            <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(summary)}><Icon name="copy" />Copy</button>
          </div>
        </div>
      </div>

      <div className="emi-section">
        <h3>Other tenures</h3>
        <p className="hint">A longer loan means a smaller EMI but more interest. Tap a row to use it.</p>
        <div className="table-wrap flat"><table className="grid report-table static emi-table">
          <thead><tr><th>Years</th><th className="num">EMI</th><th className="num">Total interest</th><th className="num">Total paid</th></tr></thead>
          <tbody>{TENURES.map(y => { const p = emiPlan({ loan, rate, years: y }); return (
            <tr key={y} className={y === years ? 'on' : ''} onClick={() => set('years', y)}><td>{y} years{y === years ? ' ✓' : ''}</td><td className="num">{full(p.emi)}</td><td className="num">{full(p.totalInterest)}</td><td className="num">{full(p.totalPaid)}</td></tr>); })}</tbody>
        </table></div>
      </div>

      <div className="emi-section">
        <h3>If the interest rate changes</h3>
        <div className="emi-rates">
          {[-1, -0.5, 0, 0.5, 1].map(d => { const r = Math.max(0, Math.round((rate + d) * 100) / 100); return (
            <button type="button" key={d} className={'emi-rate' + (d === 0 ? ' on' : '')} onClick={() => set('rate', String(r))}><small>{r}%</small><b>{full(emi(loan, r, years * 12))}</b></button>); })}
        </div>
      </div>

      <div className="emi-section">
        <h3>Can the buyer afford it?</h3>
        <p className="hint">Enter the EMI they can pay each month, or their monthly take-home pay (banks usually allow EMIs up to about half of it).</p>
        <div className="form-grid emi-afford">
          <div className="field"><label className="label" htmlFor="emi-can">EMI they can pay</label><input id="emi-can" className="input" inputMode="decimal" value={form.canPay} onChange={e => set('canPay', e.target.value)} placeholder="e.g. 45000" /></div>
          <div className="field"><label className="label" htmlFor="emi-income">Or monthly take-home pay</label><input id="emi-income" className="input" inputMode="decimal" value={form.income} onChange={e => set('income', e.target.value)} placeholder="e.g. 1.2 lakh" /></div>
          <div className="field"><label className="label" htmlFor="emi-other">Other EMIs they pay</label><input id="emi-other" className="input" inputMode="decimal" value={form.otherEmis} onChange={e => set('otherEmis', e.target.value)} placeholder="e.g. 12000" /></div>
        </div>
        {afford && (
          <div className={'notice ' + (afford.short ? 'warn' : 'success')}>
            <Icon name={afford.short ? 'alert' : 'check'} />
            <div className="grow">
              With an EMI of <b>{full(canPay)}</b> for {years} years at {rate}%, the bank can lend about <b>{money(afford.maxLoan, true)}</b>, so their budget is about <b>{money(afford.budget, true)}</b> with this down payment.
              {afford.short ? <>
                <br />They are short by <b>{money(afford.short, true)}</b>. Ways to make it work:
                <ul className="emi-ways">
                  <li>A bigger down payment of <b>{money(afford.downNeeded, true)}</b>.</li>
                  {afford.yearsNeeded && afford.yearsNeeded > years ? <li>A longer loan of <b>{afford.yearsNeeded} years</b> (EMI {full(emi(loan, rate, afford.yearsNeeded * 12))}).</li> : <li>Even 30 years isn’t enough at this EMI.</li>}
                  <li>A co-applicant (spouse, parent) to add income, or a smaller unit around <b>{money(afford.budget, true)}</b>.</li>
                </ul>
              </> : <> This home fits.</>}
            </div>
          </div>
        )}
      </div>

      <div className="emi-section">
        <button type="button" className="link-btn" onClick={() => setShowYears(s => !s)}>{showYears ? 'Hide' : 'Show'} the loan year by year</button>
        {showYears && (
          <div className="table-wrap flat"><table className="grid report-table static">
            <thead><tr><th>Year</th><th className="num">Loan repaid</th><th className="num">Interest paid</th><th className="num">Loan left</th></tr></thead>
            <tbody>{plan.schedule.map(s => <tr key={s.year}><td>Year {s.year}</td><td className="num">{full(s.principal)}</td><td className="num">{full(s.interest)}</td><td className="num">{full(s.balance)}</td></tr>)}</tbody>
          </table></div>
        )}
      </div>
      <p className="hint emi-note">Estimate only. The bank’s final rate, processing fee and approval may differ.</p>
    </div>
  );
}
