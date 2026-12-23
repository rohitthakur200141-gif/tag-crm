// Industry templates: the stages a lead moves through, the fields each lead has, and the words
// the app uses (a "site visit" in real estate is a "demo" in SaaS). Used on the server and in the browser.

// Every stage has a type, so Ask TAG's scoring, reminders and reports work whatever the stage is called.
export const STAGE_TYPES = [
  { id: 'new', label: 'New lead', hint: 'Not contacted yet. New leads start here.' },
  { id: 'positive', label: 'In progress', hint: 'Talking, interested, proposal sent…' },
  { id: 'meeting', label: 'Meeting booked', hint: 'Site visit, demo, counselling… Ask TAG reminds you before it.' },
  { id: 'later', label: 'Call back later', hint: 'Asked you to call another time.' },
  { id: 'noanswer', label: 'Not reachable', hint: 'Didn’t pick up, switched off.' },
  { id: 'won', label: 'Won', hint: 'Bought, signed, enrolled. Drops to the bottom of the queue.' },
  { id: 'lost', label: 'Lost', hint: 'Not interested. Drops to the bottom of the queue.' },
  { id: 'invalid', label: 'Wrong number', hint: 'Bad data. Drops to the bottom of the queue.' },
];
export const CLOSED_TYPES = ['won', 'lost', 'invalid'];
export const TYPE_COLORS = {
  new: '#5b3d86', positive: '#2f7a52', meeting: '#a0761f', later: '#c2622d', noanswer: '#6b6470', won: '#1f7a6b', lost: '#a3243f', invalid: '#8a8290',
};
export const STAGE_COLORS = ['#5b3d86', '#24524e', '#2f7a52', '#5f7d2e', '#7a1630', '#8f4f86', '#a8445f', '#a0761f', '#c2622d', '#6b6470', '#1f7a6b', '#a3243f', '#8a8290'];
// Stage colours saved before the Midnight & Champagne theme, shown in the refined shades.
const REFINED = {
  '#2563eb': '#5b3d86', '#0891b2': '#24524e', '#15803d': '#2f7a52', '#65a30d': '#5f7d2e', '#7c3aed': '#a0761f', '#c026d3': '#8f4f86',
  '#db2777': '#a8445f', '#d97706': '#c2622d', '#b45309': '#c2622d', '#475569': '#6b6470', '#0d9488': '#1f7a6b', '#e11d48': '#a3243f', '#78716c': '#8a8290',
  // shades from the Midnight & Champagne theme
  '#2f5b8f': '#5b3d86', '#2b7389': '#24524e', '#6b4f8f': '#a0761f', '#b7791f': '#c2622d', '#94622a': '#c2622d', '#5b6576': '#6b6470', '#b3364a': '#a3243f', '#7a746a': '#8a8290',
};
const refine = stages => stages.map(x => (REFINED[x.color] ? { ...x, color: REFINED[x.color] } : x));

const s = (name, type, color = TYPE_COLORS[type]) => ({ name, type, color });
const f = (label, type = 'text', options) => (options ? { label, type, options } : { label, type });

const END = [s('Call later', 'later'), s('No answer', 'noanswer')];

export const INDUSTRIES = {
  real_estate: {
    label: 'Real estate', icon: 'building', blurb: 'Builders, brokers, channel partners',
    stages: [s('New', 'new'), s('Interested', 'positive'), ...END, s('Site visit booked', 'meeting'), s('Booked', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Budget'), f('Location'), f('Property type', 'select', ['1 BHK', '2 BHK', '3 BHK', '4+ BHK', 'Villa', 'Plot', 'Commercial']), f('Project')],
    terms: { meeting: 'site visit', catalog: 'Properties & brochures', item: 'property', items: 'properties', person: 'buyer', places: true,
      kindHint: 'e.g. 2 & 3 BHK Apartments', priceHint: 'e.g. Starting ₹1.25 Cr*', itemIcon: '🏠' },
  },
  saas: {
    label: 'Software / SaaS', icon: 'bolt', blurb: 'Apps, software, IT services',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Demo booked', 'meeting'), s('Trial', 'positive', '#0891b2'), s('Negotiation', 'positive', '#65a30d'), ...END, s('Won', 'won'), s('Lost', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Company'), f('Team size', 'select', ['1–10', '11–50', '51–200', '200+']), f('Budget'), f('Current tool')],
    terms: { meeting: 'demo', catalog: 'Products & plans', item: 'product', items: 'products', person: 'client',
      kindHint: 'e.g. Monthly plan, Enterprise', priceHint: 'e.g. ₹999 per user / month', itemIcon: '💻' },
  },
  education: {
    label: 'Education', icon: 'spark', blurb: 'Coaching, colleges, courses, study abroad',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Counselling booked', 'meeting'), s('Application sent', 'positive', '#0891b2'), ...END, s('Enrolled', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Course'), f('Qualification'), f('City'), f('Intake', 'select', ['This month', 'Next month', 'Next 3 months', 'Next year'])],
    terms: { meeting: 'counselling session', catalog: 'Courses', item: 'course', items: 'courses', person: 'student',
      kindHint: 'e.g. 6-month online course', priceHint: 'e.g. ₹45,000 (EMI available)', itemIcon: '🎓' },
  },
  insurance: {
    label: 'Insurance', icon: 'shield', blurb: 'Health, life, motor, term plans',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Meeting booked', 'meeting'), s('Quote sent', 'positive', '#0891b2'), ...END, s('Policy issued', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Insurance type', 'select', ['Health', 'Life', 'Term', 'Motor', 'Travel', 'Business']), f('Sum assured'), f('Age', 'number'), f('Renewal date', 'date')],
    terms: { meeting: 'meeting', catalog: 'Plans', item: 'plan', items: 'plans', person: 'customer',
      kindHint: 'e.g. Family health plan', priceHint: 'e.g. From ₹1,200 / month', itemIcon: '🛡️' },
  },
  finance: {
    label: 'Loans & finance', icon: 'card', blurb: 'Home loans, personal loans, DSAs',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Documents pending', 'positive', '#0891b2'), s('Meeting booked', 'meeting'), ...END, s('Disbursed', 'won'), s('Not eligible', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Loan type', 'select', ['Home', 'Personal', 'Business', 'Car', 'Gold', 'Loan against property']), f('Loan amount'), f('Monthly income'), f('CIBIL score', 'number')],
    terms: { meeting: 'meeting', catalog: 'Loan products', item: 'product', items: 'products', person: 'customer',
      kindHint: 'e.g. Home loan', priceHint: 'e.g. From 8.5% a year', itemIcon: '💰' },
  },
  agency: {
    label: 'Agency & services', icon: 'target', blurb: 'Marketing, design, consulting, other services',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Meeting booked', 'meeting'), s('Proposal sent', 'positive', '#0891b2'), s('Negotiation', 'positive', '#65a30d'), ...END, s('Won', 'won'), s('Lost', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Company'), f('Service needed', 'select', ['SEO', 'Ads', 'Social media', 'Website', 'Branding', 'Other']), f('Monthly budget'), f('Website')],
    terms: { meeting: 'meeting', catalog: 'Services', item: 'service', items: 'services', person: 'client',
      kindHint: 'e.g. Monthly retainer', priceHint: 'e.g. From ₹25,000 / month', itemIcon: '🚀' },
  },
  healthcare: {
    label: 'Clinic & healthcare', icon: 'plus', blurb: 'Doctors, clinics, dental, hospitals, diagnostics',
    stages: [s('New', 'new'), s('Interested', 'positive'), ...END, s('Appointment booked', 'meeting'), s('Consulted', 'positive', '#0891b2'), s('Treatment started', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Concern / treatment'), f('Doctor'), f('Age', 'number'), f('Gender', 'select', ['Female', 'Male', 'Other']), f('Preferred date', 'date')],
    terms: { meeting: 'appointment', catalog: 'Treatments & packages', item: 'treatment', items: 'treatments', person: 'patient',
      kindHint: 'e.g. Dental implant, Full body check-up', priceHint: 'e.g. From ₹1,500 per session', itemIcon: '🩺' },
  },
  social_media: {
    label: 'Social media agency', icon: 'chat', blurb: 'Social media, content, influencer marketing',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Discovery call booked', 'meeting'), s('Proposal sent', 'positive', '#0891b2'), s('Negotiation', 'positive', '#65a30d'), ...END, s('Retainer signed', 'won'), s('Lost', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Brand'), f('Platforms', 'select', ['Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'X (Twitter)', 'All platforms']), f('Monthly budget'), f('Instagram / website')],
    terms: { meeting: 'discovery call', catalog: 'Packages', item: 'package', items: 'packages', person: 'client',
      kindHint: 'e.g. Instagram growth, 20 posts a month', priceHint: 'e.g. ₹30,000 / month', itemIcon: '📱' },
  },
  tech_agency: {
    label: 'Tech & IT services', icon: 'settings', blurb: 'Websites, apps, custom software, IT support',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Requirement call booked', 'meeting'), s('Estimate sent', 'positive', '#0891b2'), s('Negotiation', 'positive', '#65a30d'), ...END, s('Project won', 'won'), s('Lost', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Company'), f('Project type', 'select', ['Website', 'Mobile app', 'Custom software', 'E-commerce', 'IT support', 'Other']), f('Budget'), f('Timeline', 'select', ['As soon as possible', '1–3 months', '3–6 months', 'Later'])],
    terms: { meeting: 'requirement call', catalog: 'Services & portfolio', item: 'service', items: 'services', person: 'client',
      kindHint: 'e.g. E-commerce website', priceHint: 'e.g. From ₹1,50,000', itemIcon: '💻' },
  },
  fitness: {
    label: 'Gym & fitness', icon: 'flame', blurb: 'Gyms, yoga, dance and fitness studios, coaches',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Trial booked', 'meeting'), ...END, s('Joined', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Goal', 'select', ['Weight loss', 'Muscle gain', 'General fitness', 'Yoga', 'Sports', 'Other']), f('Preferred time', 'select', ['Morning', 'Afternoon', 'Evening']), f('Plan interest', 'select', ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly']), f('Area')],
    terms: { meeting: 'trial session', catalog: 'Memberships', item: 'membership', items: 'memberships', person: 'member',
      kindHint: 'e.g. 3-month membership', priceHint: 'e.g. ₹2,500 / month', itemIcon: '🏋️' },
  },
  travel: {
    label: 'Travel & tours', icon: 'globe', blurb: 'Tour packages, visas, flights, hotels',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Consultation booked', 'meeting'), s('Itinerary sent', 'positive', '#0891b2'), ...END, s('Trip booked', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Destination'), f('Travel date', 'date'), f('Travellers', 'number'), f('Budget')],
    terms: { meeting: 'consultation', catalog: 'Tour packages', item: 'package', items: 'packages', person: 'traveller',
      kindHint: 'e.g. 5N/6D Kerala family tour', priceHint: 'e.g. ₹24,999 per person', itemIcon: '✈️' },
  },
  automobile: {
    label: 'Automobile dealer', icon: 'target', blurb: 'Cars, bikes, used vehicles, EVs',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Test drive booked', 'meeting'), s('Quotation sent', 'positive', '#0891b2'), ...END, s('Booked', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Model'), f('Fuel', 'select', ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid']), f('Budget'), f('Exchange vehicle', 'select', ['Yes', 'No']), f('Finance needed', 'select', ['Yes', 'No'])],
    terms: { meeting: 'test drive', catalog: 'Models & offers', item: 'model', items: 'models', person: 'customer',
      kindHint: 'e.g. Compact SUV, petrol automatic', priceHint: 'e.g. Ex-showroom from ₹8.99 lakh', itemIcon: '🚗' },
  },
  interiors: {
    label: 'Interior design', icon: 'building', blurb: 'Interiors, modular kitchens, renovation',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Site measurement booked', 'meeting'), s('Design & quote sent', 'positive', '#0891b2'), ...END, s('Order confirmed', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Property type', 'select', ['1 BHK', '2 BHK', '3 BHK', '4+ BHK', 'Villa', 'Office', 'Shop']), f('Scope', 'select', ['Full home', 'Kitchen', 'Wardrobes', 'Living room', 'Renovation', 'Office']), f('Budget'), f('Location')],
    terms: { meeting: 'site measurement', catalog: 'Designs & packages', item: 'design package', items: 'design packages', person: 'client',
      kindHint: 'e.g. 2 BHK full interior package', priceHint: 'e.g. From ₹4.5 lakh', itemIcon: '🛋️' },
  },
  recruitment: {
    label: 'Recruitment & staffing', icon: 'users', blurb: 'Placements, hiring, manpower supply',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Interview scheduled', 'meeting'), s('Shortlisted', 'positive', '#0891b2'), ...END, s('Placed', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Role / skill'), f('Experience (years)', 'number'), f('Current salary'), f('Notice period', 'select', ['Immediate', '15 days', '30 days', '60 days', '90 days'])],
    terms: { meeting: 'interview', catalog: 'Open jobs', item: 'job', items: 'jobs', person: 'candidate',
      kindHint: 'e.g. Sales executive, 2–4 years', priceHint: 'e.g. ₹3–4.5 lakh a year', itemIcon: '🧑‍💼' },
  },
  solar: {
    label: 'Solar & energy', icon: 'spark', blurb: 'Rooftop solar, inverters, EV chargers',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Site survey booked', 'meeting'), s('Quote sent', 'positive', '#0891b2'), ...END, s('Order confirmed', 'won'), s('Not interested', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Monthly electricity bill'), f('Roof type', 'select', ['RCC (concrete)', 'Tin sheet', 'Ground mount']), f('System size (kW)', 'number'), f('Subsidy needed', 'select', ['Yes', 'No']), f('City')],
    terms: { meeting: 'site survey', catalog: 'Solar packages', item: 'package', items: 'packages', person: 'customer',
      kindHint: 'e.g. 3 kW on-grid rooftop system', priceHint: 'e.g. From ₹1.6 lakh after subsidy', itemIcon: '☀️' },
  },
  other: {
    label: 'Other sales', icon: 'target', blurb: 'Any business that calls leads',
    stages: [s('New', 'new'), s('Interested', 'positive'), s('Meeting booked', 'meeting'), s('Proposal sent', 'positive', '#0891b2'), ...END, s('Won', 'won'), s('Lost', 'lost'), s('Wrong number', 'invalid')],
    fields: [f('Company'), f('Budget'), f('Requirement')],
    terms: { meeting: 'meeting', catalog: 'Catalog', item: 'item', items: 'items', person: 'customer',
      kindHint: 'e.g. Category or model', priceHint: 'e.g. ₹4,999', itemIcon: '📦' },
  },
};
export const INDUSTRY_IDS = Object.keys(INDUSTRIES);

// Companies created before templates existed keep the stages they always had.
const LEGACY_STAGES = [s('New', 'new'), s('Interested', 'positive'), ...END, s('Site visit booked', 'meeting'), s('Not interested', 'lost'), s('Wrong number', 'invalid')];

const cap = w => w.charAt(0).toUpperCase() + w.slice(1);

// What a company uses, from the company row (or the signed-in user, which carries the same fields).
export function setupOf(c) {
  const id = INDUSTRIES[c?.industry] ? c.industry : 'real_estate';
  const t = INDUSTRIES[id];
  const stages = refine(Array.isArray(c?.stages) && c.stages.length ? c.stages : c?.industry ? t.stages : LEGACY_STAGES);
  const fields = Array.isArray(c?.fields) ? c.fields : c?.industry ? t.fields : [];
  const terms = { ...t.terms, Meeting: cap(t.terms.meeting), meetings: t.terms.meeting + 's', Meetings: cap(t.terms.meeting) + 's',
    Item: cap(t.terms.item), Items: cap(t.terms.items), Person: cap(t.terms.person) };
  return { industry: id, label: t.label, stages, fields, terms };
}

export const stageNames = stages => stages.map(x => x.name);
export const typeOf = (stages, name) => stages.find(x => x.name === name)?.type ?? 'positive';
export const namesOfType = (stages, ...types) => stages.filter(x => types.includes(x.type)).map(x => x.name);
// The first stage of a type ("New" for new leads, "Site visit booked" for meetings…).
export const firstOfType = (stages, type) => stages.find(x => x.type === type)?.name ?? null;
export const newStage = stages => firstOfType(stages, 'new') ?? stages[0].name;
export const stageColor = (stages, name) => stages.find(x => x.name === name)?.color ?? '#475569';

// Checks stages sent from the settings page. Returns { stages } or { error }.
export function cleanStages(input) {
  if (!Array.isArray(input) || !input.length) return { error: 'Add at least one stage.' };
  if (input.length > 15) return { error: 'You can have up to 15 stages.' };
  const out = [];
  for (const raw of input) {
    const name = String(raw?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!name) return { error: 'Every stage needs a name.' };
    if (out.some(x => x.name.toLowerCase() === name.toLowerCase())) return { error: `There are two stages called “${name}”.` };
    const type = STAGE_TYPES.some(t => t.id === raw?.type) ? raw.type : 'positive';
    const color = /^#[0-9a-f]{6}$/i.test(raw?.color ?? '') ? raw.color : TYPE_COLORS[type];
    out.push({ name, type, color });
  }
  if (!out.some(x => x.type === 'new')) return { error: 'Keep one stage of type “New lead”, so new leads have somewhere to start.' };
  return { stages: out };
}

export const FIELD_TYPES = [
  { id: 'text', label: 'Text' }, { id: 'number', label: 'Number' }, { id: 'select', label: 'Choice list' }, { id: 'date', label: 'Date' },
];

export function cleanFields(input) {
  if (!Array.isArray(input)) return { error: 'Fields are missing.' };
  if (input.length > 25) return { error: 'You can have up to 25 fields.' };
  const out = [];
  for (const raw of input) {
    const label = String(raw?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!label) return { error: 'Every field needs a name.' };
    if (out.some(x => x.label.toLowerCase() === label.toLowerCase())) return { error: `There are two fields called “${label}”.` };
    const type = FIELD_TYPES.some(t => t.id === raw?.type) ? raw.type : 'text';
    const field = { label, type };
    if (type === 'select') {
      const options = [...new Set((Array.isArray(raw.options) ? raw.options : []).map(o => String(o).trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
      if (!options.length) return { error: `Add at least one choice to “${label}”.` };
      field.options = options;
    }
    out.push(field);
  }
  return { fields: out };
}

// When stages change type by type (switching template), each old stage goes to the first new stage
// of the same type, or to the new-lead stage.
export function mapStages(from, to) {
  const map = {};
  for (const old of from) {
    const same = to.find(x => x.name.toLowerCase() === old.name.toLowerCase());
    map[old.name] = same?.name ?? firstOfType(to, old.type) ?? newStage(to);
  }
  return map;
}
