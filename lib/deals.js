// Deal pipeline setup, shared by server and browser.
// A deal moves through open stages (each with a chance of closing), then is won or lost.
import { INDUSTRIES } from './industries';

const st = (name, chance) => ({ name, chance });
const COMMON_REASONS = ['Price too high', 'Chose a competitor', 'No budget', 'Not the right time', 'Stopped responding', 'Not a fit', 'Other'];

export const DEAL_TEMPLATES = {
  real_estate: { stages: [st('Qualified', 20), st('Site visit done', 40), st('Negotiation', 60), st('Token paid', 85)],
    reasons: ['Price too high', 'Location not suitable', 'Bought elsewhere', 'Loan not approved', 'Not the right time', 'Stopped responding', 'Other'] },
  saas: { stages: [st('Qualified', 20), st('Demo done', 40), st('Proposal sent', 60), st('Negotiation', 80)],
    reasons: ['Price too high', 'Chose a competitor', 'Missing feature', 'No budget', 'Not the right time', 'Stopped responding', 'Other'] },
  education: { stages: [st('Counselling done', 30), st('Application sent', 60), st('Fee pending', 85)],
    reasons: ['Fees too high', 'Chose another institute', 'Not eligible', 'Not the right time', 'Stopped responding', 'Other'] },
  insurance: { stages: [st('Needs understood', 25), st('Quote sent', 50), st('Documents pending', 80)],
    reasons: ['Premium too high', 'Chose another insurer', 'Not eligible', 'Not the right time', 'Stopped responding', 'Other'] },
  finance: { stages: [st('Documents collected', 30), st('File logged in', 50), st('Sanctioned', 80)],
    reasons: ['Not eligible', 'Rate too high', 'Chose another lender', 'Documents incomplete', 'Stopped responding', 'Other'] },
  agency: { stages: [st('Qualified', 20), st('Proposal sent', 50), st('Negotiation', 75)], reasons: COMMON_REASONS },
  healthcare: { stages: [st('Consulted', 30), st('Treatment plan shared', 60), st('Advance paid', 85)],
    reasons: ['Cost too high', 'Chose another clinic', 'Treatment not needed', 'Not the right time', 'Stopped responding', 'Other'] },
  social_media: { stages: [st('Discovery call done', 25), st('Proposal sent', 50), st('Negotiation', 75)],
    reasons: ['Budget too low', 'Chose another agency', 'Doing it in-house', 'Not the right time', 'Stopped responding', 'Other'] },
  tech_agency: { stages: [st('Requirements clear', 25), st('Estimate sent', 50), st('Negotiation', 75)],
    reasons: ['Budget too low', 'Chose another vendor', 'Project on hold', 'Building it in-house', 'Stopped responding', 'Other'] },
  fitness: { stages: [st('Trial done', 40), st('Plan shared', 60), st('Payment pending', 85)],
    reasons: ['Fees too high', 'Joined another gym', 'Too far away', 'Not the right time', 'Stopped responding', 'Other'] },
  travel: { stages: [st('Itinerary shared', 30), st('Quote accepted', 60), st('Advance paid', 85)],
    reasons: ['Price too high', 'Booked elsewhere', 'Trip cancelled', 'Dates not available', 'Stopped responding', 'Other'] },
  automobile: { stages: [st('Test drive done', 30), st('Quotation sent', 50), st('Finance approved', 75), st('Booking amount paid', 90)],
    reasons: ['Price too high', 'Bought another brand', 'Loan not approved', 'Waiting period too long', 'Stopped responding', 'Other'] },
  interiors: { stages: [st('Measurement done', 30), st('Design shared', 50), st('Quote accepted', 75), st('Advance paid', 90)],
    reasons: ['Budget too high', 'Chose another designer', 'Project postponed', 'Stopped responding', 'Other'] },
  recruitment: { stages: [st('Profile shared', 30), st('Interview done', 50), st('Offer made', 80)],
    reasons: ['Rejected by employer', 'Took another offer', 'Salary mismatch', 'Did not join', 'Stopped responding', 'Other'] },
  solar: { stages: [st('Survey done', 30), st('Quote sent', 50), st('Loan / subsidy filed', 75), st('Advance paid', 90)],
    reasons: ['Price too high', 'Chose another installer', 'Roof not suitable', 'Loan not approved', 'Stopped responding', 'Other'] },
  other: { stages: [st('Qualified', 20), st('Proposal sent', 50), st('Negotiation', 75)], reasons: COMMON_REASONS },
};

// The company's (or signed-in user's) deal stages and lost reasons.
export function dealSetupOf(c) {
  const t = DEAL_TEMPLATES[INDUSTRIES[c?.industry] ? c.industry : 'real_estate'];
  const stages = Array.isArray(c?.dealStages) && c.dealStages.length ? c.dealStages : t.stages;
  const reasons = Array.isArray(c?.lostReasons) && c.lostReasons.length ? c.lostReasons : t.reasons;
  return { stages, reasons };
}

export function cleanDealStages(input) {
  if (!Array.isArray(input) || !input.length) return { error: 'Add at least one deal stage.' };
  if (input.length > 10) return { error: 'You can have up to 10 deal stages.' };
  const out = [];
  for (const raw of input) {
    const name = String(raw?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!name) return { error: 'Every deal stage needs a name.' };
    if (['won', 'lost'].includes(name.toLowerCase())) return { error: 'Won and Lost are added for you. Name your open stages only.' };
    if (out.some(x => x.name.toLowerCase() === name.toLowerCase())) return { error: `There are two deal stages called “${name}”.` };
    const chance = Math.round(Number(raw?.chance));
    if (!Number.isFinite(chance) || chance < 0 || chance > 100) return { error: `Chance for “${name}” must be between 0 and 100.` };
    out.push({ name, chance });
  }
  return { stages: out };
}

export function cleanReasons(input) {
  if (!Array.isArray(input)) return { error: 'Reasons are missing.' };
  const out = [];
  for (const raw of input) {
    const r = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    if (r && !out.some(x => x.toLowerCase() === r.toLowerCase())) out.push(r);
  }
  if (!out.length) return { error: 'Add at least one reason.' };
  if (out.length > 15) return { error: 'You can have up to 15 reasons.' };
  return { reasons: out };
}

// "₹1.2 Cr", "₹45 L", "₹8,500": short Indian money for cards and totals.
export function money(n, short = false) {
  const v = Number(n) || 0;
  if (short) {
    if (Math.abs(v) >= 1e7) return '₹' + +(v / 1e7).toFixed(2) + ' Cr';
    if (Math.abs(v) >= 1e5) return '₹' + +(v / 1e5).toFixed(2) + ' L';
    if (Math.abs(v) >= 1e3) return '₹' + +(v / 1e3).toFixed(1) + 'k';
  }
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

// Reads "12,50,000", "12.5 lakh", "1.2 cr", "45k" as rupees. Returns null when it can't.
export function parseMoney(input) {
  if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? Math.round(input * 100) / 100 : null;
  const s = String(input ?? '').toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, '');
  if (!s) return 0;
  const m = /^(\d+(?:\.\d+)?)(cr|crore|crores|l|lac|lakh|lakhs|k|thousand)?$/.exec(s);
  if (!m) return null;
  const mult = { cr: 1e7, crore: 1e7, crores: 1e7, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, k: 1e3, thousand: 1e3 }[m[2]] ?? 1;
  const v = Number(m[1]) * mult;
  return v > 1e12 ? null : Math.round(v * 100) / 100;
}
