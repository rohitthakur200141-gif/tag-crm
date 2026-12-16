// Real estate: unit statuses, site visit words, the booking price breakdown, payment plans and the EMI maths.
// Shared by the server and the browser.

export const UNIT_STATUS = {
  available: { label: 'Available', color: '#2f7a52' },
  hold: { label: 'On hold', color: '#b7791f' },
  booked: { label: 'Booked', color: '#5b3d86' },
  sold: { label: 'Sold', color: '#475569' },
  blocked: { label: 'Not for sale', color: '#a8a29e' },
};
export const UNIT_STATUS_IDS = Object.keys(UNIT_STATUS);
export const UNIT_KINDS = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', '5 BHK', 'Studio', 'Penthouse', 'Villa', 'Plot', 'Shop', 'Office'];
export const FACINGS = ['East', 'West', 'North', 'South', 'North-East', 'North-West', 'South-East', 'South-West'];
export const HOLD_HOURS = [[24, '1 day'], [48, '2 days'], [72, '3 days'], [168, '1 week']];

export const VISIT_STATUS = { scheduled: 'Scheduled', done: 'Visited', no_show: 'Didn’t come', cancelled: 'Cancelled' };
export const VISIT_OUTCOMES = ['Liked it, wants to book', 'Thinking it over', 'Wants another visit', 'Wants a different unit', 'Price too high', 'Didn’t like it'];
// What can come of a meeting, by business type (real estate: VISIT_OUTCOMES).
const OUTCOMES = {
  healthcare: ['Treatment advised, will start', 'Thinking it over', 'Follow-up visit needed', 'Only needed a consultation', 'Cost too high', 'Not interested'],
  fitness: ['Liked it, will join', 'Thinking it over', 'Wants another trial', 'Fees too high', 'Not interested'],
  automobile: ['Liked it, wants to book', 'Thinking it over', 'Wants another model', 'Waiting for finance', 'Price too high', 'Not interested'],
  recruitment: ['Selected', 'Next round', 'On hold', 'Rejected', 'Didn’t like the role'],
};
const GENERAL_OUTCOMES = ['Went well, wants to go ahead', 'Thinking it over', 'Wants another meeting', 'Needs something different', 'Price too high', 'Not interested'];
export const outcomesFor = industry => (industry === 'real_estate' ? VISIT_OUTCOMES : OUTCOMES[industry] ?? GENERAL_OUTCOMES);
export const REMINDER_HOURS = [[0, 'Off'], [1, '1 hour before'], [2, '2 hours before'], [3, '3 hours before'], [24, 'A day before']];

// A unit's short name: "A-1204".
export const unitName = u => [u.towerName ?? u.tower, u.number].filter(Boolean).join('-');

// ---------- booking price ----------
export const PRICE_PARTS = [['basic', 'Basic price'], ['plc', 'Preferred location charge (PLC)'], ['parking', 'Car parking'], ['club', 'Club house & amenities'], ['other', 'Other charges']];
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

// Agreement value (before GST), GST, total; stamp duty and registration are shown as an estimate the buyer pays the government.
export function bookingTotals(price = {}) {
  const parts = PRICE_PARTS.map(([k, label]) => ({ key: k, label: k === 'other' && price.otherLabel ? price.otherLabel : label, amount: r2(price[k]) })).filter(p => p.amount > 0);
  const agreement = r2(parts.reduce((a, p) => a + p.amount, 0));
  const gstPct = Number(price.gstPct) || 0;
  const gst = Math.round(agreement * gstPct / 100);
  const total = r2(agreement + gst);
  const stamp = Math.round(agreement * (Number(price.stampPct) || 0) / 100);
  const registration = r2(price.registration);
  return { parts, agreement, gstPct, gst, total, stamp, registration, government: r2(stamp + registration) };
}

// ---------- payment plans ----------
// Each row: [name, % of the total, days after booking (a first guess; dates can be changed)].
export const PLAN_TEMPLATES = [
  { id: 'clp', label: 'Construction-linked', rows: [['Booking amount', 10, 0], ['On agreement', 10, 30], ['On foundation', 15, 90], ['On 5th slab', 15, 180], ['On 10th slab', 15, 270], ['On brickwork', 10, 360], ['On possession', 25, 540]] },
  { id: '1090', label: '10 : 90 (rest on possession)', rows: [['Booking amount', 10, 0], ['On possession', 90, 540]] },
  { id: 'down', label: 'Down payment', rows: [['Booking amount', 10, 0], ['Within 45 days', 85, 45], ['On possession', 5, 540]] },
  { id: 'loan', label: 'Own money + home loan', rows: [['Booking amount', 10, 0], ['Own contribution', 10, 30], ['Home loan disbursal', 80, 60]] },
];

const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Rows for a template and total; the rounding difference goes on the last row so the plan adds up exactly.
export function planRows(templateId, total, startIso) {
  const t = PLAN_TEMPLATES.find(x => x.id === templateId);
  if (!t) return [];
  const rows = t.rows.map(([name, pct, days]) => ({ name, dueDate: addDays(startIso, days), amount: Math.round(total * pct / 100) }));
  const diff = r2(total - rows.reduce((a, r) => a + r.amount, 0));
  rows[rows.length - 1].amount = r2(rows[rows.length - 1].amount + diff);
  return rows;
}

// ---------- EMI ----------
// Monthly EMI on a loan at a yearly rate over a number of months (reducing balance, as banks work it out).
export function emi(loan, yearlyRate, months) {
  const P = Number(loan) || 0, n = Math.round(Number(months) || 0), r = (Number(yearlyRate) || 0) / 1200;
  if (P <= 0 || n <= 0) return 0;
  if (r === 0) return P / n;
  const f = Math.pow(1 + r, n);
  return (P * r * f) / (f - 1);
}

// The loan a monthly EMI can repay: the other way round, "how big a loan can they afford?".
export function loanFor(monthly, yearlyRate, months) {
  const E = Number(monthly) || 0, n = Math.round(Number(months) || 0), r = (Number(yearlyRate) || 0) / 1200;
  if (E <= 0 || n <= 0) return 0;
  if (r === 0) return E * n;
  return (E * (Math.pow(1 + r, n) - 1)) / (r * Math.pow(1 + r, n));
}

// Everything the calculator shows: EMI, total interest, total paid, and the balance year by year.
export function emiPlan({ loan, rate, years }) {
  const months = Math.round((Number(years) || 0) * 12);
  const monthly = emi(loan, rate, months);
  const r = (Number(rate) || 0) / 1200;
  const schedule = [];
  let balance = Number(loan) || 0;
  for (let y = 1; y <= Math.ceil(months / 12); y++) {
    let principal = 0, interest = 0;
    for (let m = 0; m < 12 && (y - 1) * 12 + m < months; m++) {
      const i = balance * r, p = Math.min(balance, monthly - i);
      interest += i; principal += p; balance -= p;
    }
    schedule.push({ year: y, principal: Math.round(principal), interest: Math.round(interest), balance: Math.max(0, Math.round(balance)) });
  }
  const totalPaid = monthly * months;
  return { months, emi: Math.round(monthly), totalInterest: Math.round(totalPaid - (Number(loan) || 0)), totalPaid: Math.round(totalPaid), schedule };
}
