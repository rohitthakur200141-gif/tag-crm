// Plans are defined in code so prices and limits live in one place.
// Prices are in rupees per user per month. `yearly` is the per-month price when paying for a year up front.

export const TRIAL_DAYS = 14;

// Team discount: buying this many users or more takes this much off the whole bill.
export const BULK = { minSeats: 6, percent: 10 };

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
      'Manager view of every lead and call',
      'Team activity on the dashboard',
      'Ask TAG for managers: who is calling now, who missed follow-ups',
      `${BULK.percent}% off for ${BULK.minSeats} or more users`,
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'For developers with channel partners and large sales floors.',
    price: null,
    comingSoon: true,
    features: [
      'Everything in Team',
      'Dialer inside the CRM, on laptop and phone',
      'Call recording with no announcement on the phone',
      'AI call summary in Hindi and English, notes filled in for you',
      'Your company number shown to every lead',
      'Leads arrive live from 99acres, MagicBricks, Housing and Facebook ads',
      'Auto-share new leads across callers, round-robin',
      'Site visit planner with SMS reminders to buyers',
      'Channel partner portal with their own lead tracking',
      'Listen to any caller’s calls',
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

// What a company may do right now. `company` has plan, seats and planExpiresAt.
export function accessFor(company) {
  const expires = new Date(company.planExpiresAt);
  const active = expires > new Date();
  const plan = company.plan;
  const team = active && (plan === 'trial' || plan === 'team');
  return {
    plan,
    planName: plan === 'trial' ? 'Free trial' : PLANS[plan]?.name ?? plan,
    active,
    expiresAt: expires.toISOString(),
    daysLeft: Math.max(0, Math.ceil((expires - Date.now()) / 864e5)),
    seats: plan === 'calling' ? 1 : company.seats,
    features: { calling: active, team },
  };
}
