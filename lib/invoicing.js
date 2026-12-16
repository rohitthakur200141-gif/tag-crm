// Quotes, invoices, payments and after-sale lists, shared by the server and the browser,
// so the totals people see while typing are exactly what gets saved.

// GST state codes (place of supply).
export const GST_STATES = [
  ['01', 'Jammu & Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'],
  ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'],
  ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'],
  ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
  ['35', 'Andaman & Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other territory'],
];
export const stateName = code => GST_STATES.find(([c]) => c === code)?.[1] ?? '';
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
// A GSTIN: 2-digit state, PAN, entity number, Z, check character. Its first two digits are the state.
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const PAYMENT_MODES = ['UPI', 'Bank transfer', 'Cheque', 'Cash', 'Card', 'Home loan disbursal', 'Other'];
export const FILE_KINDS = ['KYC', 'Agreement', 'Payment proof', 'Photo', 'Other'];
export const TICKET_STATUS = [['open', 'Open'], ['in_progress', 'In progress'], ['waiting', 'Waiting on customer'], ['closed', 'Closed']];
export const TICKET_PRIORITY = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']];
export const QUOTE_STATUS = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected' };
export const INVOICE_STATUS = { draft: 'Draft', issued: 'Issued', cancelled: 'Cancelled' };

// A starting onboarding checklist for a won deal, by industry.
export const CHECKLISTS = {
  real_estate: ['Booking form signed', 'KYC collected (PAN, Aadhaar, photos)', 'Booking amount received', 'Agreement for sale signed', 'Home loan sanctioned', 'Agreement registered', 'Possession handed over'],
  saas: ['Kick-off call done', 'Account created', 'Data imported', 'Team trained', 'First invoice paid', 'Check-in after 30 days'],
  education: ['Application form complete', 'Documents verified', 'Fee paid', 'Enrolment confirmed', 'Welcome kit sent'],
  insurance: ['Proposal form signed', 'KYC collected', 'Medical done (if needed)', 'Premium received', 'Policy issued', 'Policy copy delivered'],
  finance: ['Application logged', 'Documents collected', 'Sanction letter issued', 'Agreement signed', 'Amount disbursed'],
  agency: ['Agreement signed', 'Advance received', 'Kick-off call done', 'Work started', 'First report sent', 'Feedback taken'],
  healthcare: ['Consent form signed', 'ID and medical history collected', 'Advance paid', 'Treatment scheduled', 'Follow-up visit booked', 'Feedback taken'],
  social_media: ['Contract signed', 'Advance received', 'Brand kit and logins received', 'Content calendar approved', 'First posts live', 'Monthly report sent'],
  tech_agency: ['Contract / scope signed', 'Advance received', 'Kick-off meeting done', 'Design approved', 'Development done', 'Go-live', 'Final payment received'],
  fitness: ['Form and ID collected', 'Fees paid', 'Fitness assessment done', 'Trainer assigned', 'Welcome kit given', '30-day check-in'],
  travel: ['Advance received', 'Traveller documents collected', 'Flights booked', 'Hotels confirmed', 'Vouchers and itinerary sent', 'Full payment received', 'Feedback after the trip'],
  automobile: ['Booking amount received', 'KYC collected', 'Finance approved', 'Insurance done', 'Registration done', 'Vehicle delivered', 'First service reminder set'],
  interiors: ['Agreement signed', 'Advance received', 'Final design approved', 'Material ordered', 'Work started', 'Handover done', 'Final payment received'],
  recruitment: ['Offer letter received', 'Documents verified', 'Candidate joined', '30-day check', 'Invoice raised to employer', 'Payment received'],
  solar: ['Advance received', 'Subsidy documents collected', 'Net-meter application filed', 'Installation done', 'Net meter installed', 'Subsidy received', 'Final payment received'],
  other: ['Order confirmed', 'Payment received', 'Delivered / started', 'Customer trained', 'Feedback taken'],
};
// The GST rate a new quote line starts with (it can be changed on each line). Healthcare services are mostly exempt.
export const DEFAULT_GST = { real_estate: 5, healthcare: 0 };
export const checklistFor = industry => CHECKLISTS[industry] ?? CHECKLISTS.other;

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

// Lines and totals. intra = same state as the company: CGST + SGST; otherwise IGST.
export function computeTotals(items, { intra = true } = {}) {
  const lines = (items ?? []).map(it => {
    const qty = Number(it.qty) || 0, rate = Number(it.rate) || 0, discount = Math.min(100, Math.max(0, Number(it.discount) || 0)), gst = Number(it.gst) || 0;
    const gross = r2(qty * rate);
    const off = r2(gross * discount / 100);
    const taxable = r2(gross - off);
    const tax = r2(taxable * gst / 100);
    return { ...it, gross, off, taxable, tax, cgst: intra ? r2(tax / 2) : 0, sgst: intra ? r2(tax / 2) : 0, igst: intra ? 0 : tax, amount: r2(taxable + tax) };
  });
  const sum = k => r2(lines.reduce((a, l) => a + l[k], 0));
  const exact = r2(sum('taxable') + sum('tax'));
  const total = Math.round(exact);
  // GST summary by rate, as invoices show it.
  const byRate = {};
  for (const l of lines) {
    const k = String(Number(l.gst) || 0);
    byRate[k] ??= { rate: Number(k), taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    for (const f of ['taxable', 'cgst', 'sgst', 'igst']) byRate[k][f] = r2(byRate[k][f] + l[f]);
  }
  return { lines, gross: sum('gross'), discount: sum('off'), taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'),
    tax: sum('tax'), roundOff: r2(total - exact), total, intra, byRate: Object.values(byRate).sort((a, b) => a.rate - b.rate) };
}

// 1,25,50,000 → "One Crore Twenty-Five Lakh Fifty Thousand Rupees Only"
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below100(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''); }
function below1000(n) { return n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + below100(n % 100) : '') : below100(n); }
export function amountInWords(amount) {
  let n = Math.round(Math.abs(Number(amount) || 0));
  if (!n) return 'Zero Rupees Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push((crore >= 1000 ? amountInWords(crore).replace(' Rupees Only', '') : below1000(crore)) + ' Crore');
  if (lakh) parts.push(below100(lakh) + ' Lakh');
  if (thousand) parts.push(below100(thousand) + ' Thousand');
  if (n) parts.push(below1000(n));
  return parts.join(' ') + ' Rupees Only';
}

// Financial year of a date (April to March): 2026-12-14 → "2026-27".
export function financialYear(iso) {
  const [y, m] = iso.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export const inr = n => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
