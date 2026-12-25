// Plans are defined in code so prices and limits live in one place.
// Prices are in rupees per user per month. `yearly` is the per-month price when paying for a year up front.

export const TRIAL_DAYS = 5;

// A 'month' plan lasts this many days. Yearly plans last a year.
export const PLAN_DAYS = 28;
export const periodText = period => (period === 'year' ? '1 year' : `${PLAN_DAYS} days`);

// Auto-pay: we email this many days before the money is taken at the latest. Banks allow auto-pay below ₹15,000 without a PIN.
export const AUTOPAY_NOTICE_DAYS = 2;
export const AUTOPAY_MAX_RUPEES = 14999;

// Team discount: buying this many users or more takes this much off the whole bill.
export const BULK = { minSeats: 6, percent: 10 };

// Where quote requests go. Set NEXT_PUBLIC_SUPPORT_EMAIL before building to change it.
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'rohitsingh@taskauraglobal.com';

// Work our team does for customers. It is sold separately; no plan includes it, nor does the trial. `from` is the starting
// price in rupees (none = quoted), paid once, or every month when `monthly`. Keep in step with pricing.mjs in the website.
// Automation is then switched on per company: DEPLOY.md.
export const SERVICES = [
  { id: 'whatsapp', icon: 'whatsapp', name: 'WhatsApp automation', from: 35000, blurb: 'Welcome messages, follow-ups and reminders that go out by themselves on WhatsApp.' },
  { id: 'instagram', icon: 'instagram', name: 'Instagram automation', from: 35000, blurb: 'Automatic replies on Instagram, with new enquiries sent into your CRM.' },
  { id: 'custom', icon: 'bolt', name: 'Any other automation', from: null, blurb: 'Email, SMS, tasks, alerts or something of your own. Tell us what you want and we’ll build it.' },
  { id: 'website', icon: 'globe', name: 'Website development', from: 41000, blurb: 'A website for your business that works on phones and brings enquiries into your CRM.' },
  { id: 'app', icon: 'mobile', name: 'App development', from: null, blurb: 'A mobile app for your customers or your team, planned and built with you.' },
  { id: 'software', icon: 'code', name: 'Software development', from: null, blurb: 'Your own software for the way your business works.' },
  { id: 'meta-ads', icon: 'meta', name: 'Meta ads', from: 21000, monthly: true, blurb: 'We run your Facebook and Instagram ads and send the leads into your CRM.' },
];
// Appointments with our expert (app/api/expert). We call to fix the exact time.
export const EXPERT_TIMES = ['Morning', 'Afternoon', 'Evening'];

export const PLANS = {
  calling: {
    id: 'calling',
    name: 'Calling',
    tagline: 'For a single caller who wants to stop dialling by hand.',
    price: 999,
    yearly: 799,
    perUser: false,
    maxSeats: 1,
    features: [
      'Tap-to-call queue using your own phone and SIM',
      'Call from your laptop with Phone Link, or scan to dial',
      'Import Excel, CSV, PDF, photos, contacts and Word files',
      'Paste thousands of leads at once',
      'Quick “How did it go?” after every call, with call time',
      'Full call history on every lead',
      'Ask TAG AI: who to call first, missed callbacks, reminders',
      'Spoken morning plan and spoken reminders',
      'Brief before each call and WhatsApp follow-ups',
      'Duplicate number detection',
    ],
  },
  team: {
    id: 'team',
    name: 'Team',
    tagline: 'For sales teams and managers running several callers.',
    price: 1199,
    yearly: 999,
    perUser: true,
    minSeats: 2,
    maxSeats: 200,
    popular: true,
    features: [
      'Everything in Calling',
      'Add callers and admins',
      'Assign leads to each caller',
      'Auto-share new leads across callers, round-robin',
      'Manager view of every lead and call',
      'Team activity on the dashboard',
      'Ask TAG for managers: who is calling now, who missed follow-ups',
      `${BULK.percent}% off for ${BULK.minSeats} or more users`,
    ],
  },
  // Not bought online: built and priced for each customer after a call with our expert.
  business: {
    id: 'business',
    name: 'Premium',
    tagline: 'What you need, we will create. Tell our expert, and we build it for you.',
    price: null,
    features: [
      'Everything in Team',
      'Additional features made for your business',
      'Dialer inside the CRM, on laptop and phone',
      'Call recording and AI call summary in Hindi and English',
      'Your company number shown to every lead',
      'Leads from 99acres, MagicBricks, Housing and Facebook ads',
      'WhatsApp, Instagram and other automations',
      'Connect the other software you use',
      'One expert to plan it with you',
    ],
  },
};

export const PAID_PLANS = ['calling', 'team'];

// Price for a plan, number of users and billing period. Used by the pricing cards and by checkout.
export function quote(planId, seats, period) {
  const plan = PLANS[planId];
  if (!plan || !PAID_PLANS.includes(planId)) return null;
  const count = plan.perUser ? Math.round(Number(seats)) : 1;
  if (!Number.isFinite(count) || count < (plan.minSeats ?? 1) || count > plan.maxSeats) return null;
  if (period !== 'month' && period !== 'year') return null;
  const months = period === 'year' ? 12 : 1;
  const perMonth = period === 'year' ? plan.yearly : plan.price;
  const listRupees = perMonth * count * months;
  const discountPercent = plan.perUser && count >= BULK.minSeats ? BULK.percent : 0;
  const discountRupees = Math.round((listRupees * discountPercent) / 100);
  const rupees = listRupees - discountRupees;
  return { plan: planId, seats: count, period, perMonth, listRupees, discountPercent, discountRupees, rupees, paise: rupees * 100 };
}

// What a company may do right now. `company` has plan, seats, planExpiresAt and automationsOn, and
// where it matters trialStartedAt (null = the free trial hasn't begun) and graceUntil (an auto-pay payment is on its way).
export function accessFor(company) {
  const expires = new Date(company.planExpiresAt);
  const active = expires > new Date() || (company.graceUntil != null && new Date(company.graceUntil) > new Date());
  const plan = company.plan;
  const team = active && (plan === 'trial' || plan === 'team');
  return {
    plan,
    planName: plan === 'trial' ? 'Free trial' : PLANS[plan]?.name ?? plan,
    active,
    notStarted: plan === 'trial' && company.trialStartedAt === null,
    expiresAt: expires.toISOString(),
    daysLeft: Math.max(0, Math.ceil((expires - Date.now()) / 864e5)),
    seats: plan === 'calling' ? 1 : company.seats,
    features: { calling: active, team, automation: active && Boolean(company.automationsOn) },
  };
}
