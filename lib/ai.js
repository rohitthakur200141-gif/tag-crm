import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { firstOfType, setupOf, typeOf } from './industries';
import { askGemini, geminiConfigured, geminiPaid } from './gemini';

// Claude powers Ask TAG's answers when ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) is set;
// otherwise Gemini does when GEMINI_API_KEY is set (lib/gemini.js).
// Without it, every AI feature falls back to the built-in rules below, so nothing breaks.
export const MODEL = 'claude-opus-5-5';
export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
export const aiConfigured = () => claudeConfigured() || geminiConfigured();
export const aiName = () => (claudeConfigured() ? 'claude' : 'gemini');

let client;
function claude() {
  client ??= new Anthropic();
  return client;
}

// One request to the AI. personal: the request holds a customer's details, which must never go to a free Gemini key.
export async function askAI({ personal, ...request }) {
  if (claudeConfigured()) return askClaude(request);
  if (!geminiConfigured() || (personal && !geminiPaid())) return null;
  return askGemini({ maxTokens: 2000, ...request });
}

// One request to Claude. With a schema, the reply is JSON that matches it.
// Returns null when Claude is not set up, refuses, or fails, so callers use their fallback.
async function askClaude({ system, messages, schema, maxTokens = 2000 }) {
  try {
    const response = await claude().beta.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // if Claude declines, the API retries on its recommended fallback model
      output_config: { effort: 'low', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
      system,
      messages,
    });
    if (response.stop_reason === 'refusal') return null;
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
    if (!text) return null;
    return schema ? JSON.parse(text) : text;
  } catch (error) {
    console.error('Claude request failed:', error?.status ?? '', error?.message ?? error);
    return null;
  }
}

// ---------- lead score (no AI call needed: instant for thousands of leads) ----------

const BASE = {
  'Site visit booked': 86, Interested: 76, 'Call later': 62, New: 56, 'No answer': 42, Won: 6, 'Not interested': 8, 'Wrong number': 2,
};
// The rules below are written with these names; a company's own stages are read through their type.
const CANON = { new: 'New', positive: 'Interested', later: 'Call later', noanswer: 'No answer', meeting: 'Site visit booked', won: 'Won', lost: 'Not interested', invalid: 'Wrong number' };
export const canonical = (setup, status) => CANON[typeOf(setup.stages, status)] ?? 'Interested';

// lead: { status, nextCallAt, createdAt, calls, lastCallAt, details }; setup: the company's setupOf().
// Returns { score: 1-99, reason } where reason is the biggest factor in plain words.
export function scoreLead(lead, now = Date.now(), setup = setupOf(null)) {
  const status = canonical(setup, lead.status);
  let score = BASE[status] ?? 50;
  const reasons = [];
  if (status === 'Site visit booked') reasons.push([30, `${lead.status}`]);
  if (status === 'Interested') reasons.push([25, lead.status === 'Interested' ? 'Showed interest' : lead.status]);
  if (status === 'Won') reasons.push([60, `${lead.status}: already a customer`]);

  if (lead.nextCallAt) {
    const until = new Date(lead.nextCallAt).getTime() - now;
    if (until <= 0) {
      const late = -until / 36e5;
      score += late > 24 ? 10 : 15;
      reasons.push([40, late > 24 ? 'Callback overdue' : 'Callback due now']);
    } else if (until < 2 * 36e5) {
      score += 8;
      reasons.push([20, 'Callback in the next 2 hours']);
    }
  }

  const calls = Number(lead.calls || 0);
  const ageHours = (now - new Date(lead.createdAt).getTime()) / 36e5;
  if (calls === 0 && ageHours < 48 && status === 'New') {
    score += 14;
    reasons.push([35, 'Fresh lead, call while it is warm']);
  } else if (calls === 0 && status === 'New') {
    reasons.push([5, 'Not called yet']);
  }

  if (status === 'No answer' && calls > 1) {
    score -= Math.min(24, (calls - 1) * 6);
    reasons.push([15, `${calls} calls without an answer`]);
  }

  if (lead.lastCallAt && status !== 'Site visit booked') {
    const since = (now - new Date(lead.lastCallAt).getTime()) / 36e5;
    if (since < 3) { score -= 10; reasons.push([10, 'Called in the last 3 hours']); }
    else if (since > 24 * 10 && ['Interested', 'Call later'].includes(status)) { score += 6; reasons.push([22, 'No contact for over 10 days']); }
  }

  const details = Object.entries(lead.details || {}).map(([k, v]) => `${k} ${v}`).join(' ').toLowerCase();
  if (/budget|cr\b|crore|lakh|lac\b/.test(details)) score += 3;
  if (/urgent|immediate|ready to move|this month|asap/.test(details)) { score += 6; reasons.push([18, 'Wants it soon']); }

  if (status === 'Not interested') reasons.push([50, 'Said not interested']);
  if (status === 'Wrong number') reasons.push([50, 'Wrong number']);

  reasons.sort((a, b) => b[0] - a[0]);
  return { score: Math.max(1, Math.min(99, Math.round(score))), reason: reasons[0]?.[1] ?? 'In the queue' };
}

// ---------- rule-based helpers used when Claude is not set up ----------

const pick = (details, ...keys) => {
  for (const [k, v] of Object.entries(details || {})) if (keys.some(key => k.toLowerCase().includes(key))) return String(v);
  return '';
};

export function leadFacts(lead) {
  const d = lead.details || {};
  return {
    first: lead.name.split(' ')[0],
    budget: pick(d, 'budget', 'price'),
    location: pick(d, 'location', 'area', 'city', 'locality'),
    project: pick(d, 'project', 'property'),
    bhk: pick(d, 'bhk', 'config', 'type', 'requirement'),
    source: pick(d, 'source'),
    remarks: pick(d, 'remark', 'note', 'comment'),
  };
}

export function ruleBrief(lead, calls, setup = setupOf(null)) {
  const f = leadFacts(lead);
  const status = canonical(setup, lead.status);
  const homes = setup.industry === 'real_estate';
  const meeting = setup.terms.meeting;
  const last = calls.find(c => c.notes);
  const want = [f.bhk, f.location && `in ${f.location}`, f.budget && `around ${f.budget}`].filter(Boolean).join(' ');
  const summary = [
    calls.length ? `${calls.length} call${calls.length === 1 ? '' : 's'} so far, last outcome: ${calls[0].status}.` : 'First call to this lead.',
    want && `Looking for ${want}.`,
    f.project && `Interested in ${f.project}.`,
    f.source && `Came from ${f.source}.`,
    last && `Last note: “${last.notes.slice(0, 160)}”`,
    !last && f.remarks && `Remarks: ${f.remarks.replace(/\.?$/, '.')}`,
  ].filter(Boolean).join(' ');

  const opener = status === 'Site visit booked'
    ? `Hi ${f.first}, this is a quick call to confirm your ${meeting}${f.project ? ' for ' + f.project : ''}. Is the time still good for you?`
    : calls.length
      ? `Hi ${f.first}, following up on our last conversation${f.bhk ? ' about the ' + f.bhk : ''}. Is this a good time for two minutes?`
      : `Hi ${f.first}, I'm calling about your enquiry${f.project ? ' for ' + f.project : f.bhk ? ' for a ' + f.bhk : ''}${f.location ? ' in ' + f.location : ''}. Is this a good time to talk?`;

  const tips = [];
  if (!f.budget) tips.push('Ask their budget range.');
  if (homes && !f.bhk) tips.push('Confirm the configuration they want (1, 2 or 3 BHK).');
  if (homes && !f.location) tips.push('Ask which areas work for them.');
  if (!homes) tips.push('Ask what problem they want to solve and by when.');
  tips.push(status === 'Interested' || status === 'Call later' ? `Offer a ${meeting} and fix a time on this call.` : 'Find out who else is part of the decision.');
  if (status === 'No answer') tips.push('If they don’t pick up, send a WhatsApp right after.');
  return { summary, opener, tips: tips.slice(0, 4) };
}

export function ruleMessage(lead, company, setup = setupOf(null)) {
  const f = leadFacts(lead);
  const homes = setup.industry === 'real_estate';
  const meeting = setup.terms.meeting;
  const about = f.project || (homes ? (f.bhk ? `${f.bhk} homes${f.location ? ' in ' + f.location : ''}` : 'your property enquiry') : 'your enquiry');
  const by = company ? ` – ${company}` : '';
  switch (canonical(setup, lead.status)) {
    case 'Site visit booked':
      return homes
        ? `Hi ${f.first}, looking forward to showing you ${about}. Please share a convenient time and I'll send the location pin. See you soon!${by}`
        : `Hi ${f.first}, looking forward to our ${meeting}. Please confirm the time works for you. See you soon!${by}`;
    case 'No answer':
      return `Hi ${f.first}, I tried calling you about ${about}. When is a good time to talk? You can also reply here.${by}`;
    case 'Interested':
      return `Hi ${f.first}, thank you for your time today. As discussed, here are the details of ${about}. ${homes ? 'Would you like to visit the site this weekend?' : `Shall we fix a ${meeting} this week?`}${by}`;
    case 'Call later':
      return `Hi ${f.first}, as discussed I'll call you back about ${about}. Let me know if another time suits you better.${by}`;
    case 'Won':
      return `Hi ${f.first}, thank you for choosing us! If you need anything at all, just message me here.${by}`;
    default:
      return `Hi ${f.first}, thank you for your interest in ${about}. Can I share the ${homes ? 'floor plans and price list' : 'details and pricing'} with you here?${by}`;
  }
}

const NEXT = [
  [/site visit|visit (on|this|next)|come (to|for) (the )?site|will visit|demo (on|this|next|at|booked|fixed)|book(ed)? (a )?demo|meeting (on|at|fixed|booked)|counsell?ing (on|at|booked)/i, 'Site visit booked'],
  [/\b(signed|paid|bought|booked the|enrolled|closed the deal|deal done|converted|purchased)\b/i, 'Won'],
  [/not interested|no interest|don'?t call|do not call|already bought|not looking/i, 'Not interested'],
  [/wrong number|not .* person|doesn'?t know/i, 'Wrong number'],
  [/no answer|not picking|did ?n[o']t pick|switched off|busy tone|not reachable|didn'?t answer/i, 'No answer'],
  [/call (me )?(back|later|tomorrow|next|in the evening|on )|busy now|in a meeting|driving/i, 'Call later'],
  [/interested|send (me )?(details|brochure|price)|share (details|brochure|price)|liked|wants? to know/i, 'Interested'],
];

// offset: the caller's Date#getTimezoneOffset(), so "tomorrow 6 pm" means 6 pm where the caller is.
function suggestTime(text, offset = 0) {
  const t = text.toLowerCase();
  // Work in the caller's wall-clock time using UTC methods, then shift back.
  const now = new Date(Date.now() - offset * 6e4);
  const shift = d => new Date(d.getTime() + offset * 6e4);
  const set = (days, h) => { const d = new Date(now); d.setUTCDate(now.getUTCDate() + days); d.setUTCHours(h, 0, 0, 0); return shift(d); };
  const hour = (() => { const m = t.match(/\b(\d{1,2})\s*(am|pm)\b/); if (!m) return null; let h = Number(m[1]) % 12; if (m[2] === 'pm') h += 12; return h; })();
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const day = days.findIndex(x => t.includes(x));
  if (day >= 0) return set(((day - now.getUTCDay() + 7) % 7) || 7, hour ?? 11);
  if (/day after tomorrow/.test(t)) return set(2, hour ?? 11);
  if (/tomorrow/.test(t)) return set(1, hour ?? 11);
  if (/next week/.test(t)) return set(7, hour ?? 11);
  if (/weekend/.test(t)) return set(((6 - now.getUTCDay() + 7) % 7) || 7, hour ?? 11);
  if (/evening|tonight/.test(t)) return now.getUTCHours() < 18 ? set(0, 18) : set(1, 18);
  if (/in (an|1) hour|after an hour/.test(t)) return new Date(Date.now() + 36e5);
  if (hour !== null) return hour > now.getUTCHours() ? set(0, hour) : set(1, hour);
  return null;
}

function set2Days(offset) {
  const d = new Date(Date.now() - offset * 6e4);
  d.setUTCDate(d.getUTCDate() + 2); d.setUTCHours(11, 0, 0, 0);
  return new Date(d.getTime() + offset * 6e4);
}

const TYPE_OF_CANON = Object.fromEntries(Object.entries(CANON).map(([type, name]) => [name, type]));

export function ruleTidy(notes, lead, offset = 0, setup = setupOf(null)) {
  const text = String(notes || '');
  const guess = NEXT.find(([re]) => re.test(text))?.[1] ?? null;
  // Turn the guess into this company's own stage of that type.
  const own = guess ? firstOfType(setup.stages, TYPE_OF_CANON[guess]) : null;
  const status = guess && own ? guess : null;
  let when = suggestTime(text, offset);
  if (!when && status === 'No answer') when = new Date(Date.now() + 3 * 36e5);
  if (!when && status === 'Interested') when = set2Days(offset);
  const budget = text.match(/(\d+(?:\.\d+)?)\s*(cr|crore|l|lakh|lac|lakhs)\b/i);
  const bhk = text.match(/\b(\d)\s*bhk\b/i);
  const points = [
    bhk && `Wants ${bhk[1]} BHK`,
    budget && `Budget about ${budget[1]} ${/^c/i.test(budget[2]) ? 'Cr' : 'Lakh'}`,
    /loan|finance|emi/i.test(text) && 'Asked about home loan',
    /wife|husband|family|father|parents/i.test(text) && 'Family is part of the decision',
    /ready to move|possession|rera/i.test(text) && 'Asked about possession or RERA',
  ].filter(Boolean);
  const clean = text.replace(/\s+/g, ' ').trim().replace(/^./, c => c.toUpperCase());
  const summary = points.length ? `${points.join('. ')}.\nNotes: ${clean}` : clean;
  return { summary: summary.slice(0, 600), status: own ?? lead.status, nextCallAt: when ? when.toISOString() : null };
}
