import { query } from '@/lib/db';
import { findLead } from '@/lib/leads';
import { route, json, fail, readBody, text } from '@/lib/api';
import { setupOf, stageNames } from '@/lib/industries';
import { aiConfigured, aiName, askAI, ruleBrief, ruleMessage, ruleTidy, scoreLead } from '@/lib/ai';
import { replyLanguageRule } from '@/lib/i18n/languages';

const system = setup => `You are Ask TAG, the AI co-pilot inside TAG CRM, a calling CRM used by sales teams in India.
This company works in ${setup.label.toLowerCase()}. Callers phone ${setup.terms.person}s about their enquiries; the main next step is a ${setup.terms.meeting}.
Be practical, short and specific to this lead. Use simple words a caller can read in seconds.
Never invent facts about the lead or the offering that are not in the data. Prices are in Indian rupees.`;

const schemas = stages => ({
  brief: {
    type: 'object', additionalProperties: false, required: ['summary', 'opener', 'tips'],
    properties: {
      summary: { type: 'string', description: 'Two or three sentences: who this is, what they want, where things stand.' },
      opener: { type: 'string', description: 'The first sentence the caller should say, addressing the lead by first name.' },
      tips: { type: 'array', items: { type: 'string' }, description: 'Two to four short things to ask or do on this call.' },
    },
  },
  message: {
    type: 'object', additionalProperties: false, required: ['message'],
    properties: { message: { type: 'string', description: 'A short, warm WhatsApp follow-up message under 60 words, no emojis overload, signed with the company name.' } },
  },
  tidy: {
    type: 'object', additionalProperties: false, required: ['summary', 'status', 'nextCallAt'],
    properties: {
      summary: { type: 'string', description: 'The caller’s rough notes rewritten as a clean call summary: needs, budget, objections, next step.' },
      status: { type: 'string', enum: stageNames(stages), description: 'The lead’s stage after this call: one of the company’s own stages.' },
      nextCallAt: { type: 'string', description: 'Suggested next callback as an ISO 8601 date-time with timezone offset, or an empty string if no callback is needed.' },
    },
  },
});

// POST /api/ai/lead { leadId, action: 'brief' | 'message' | 'tidy', notes?, timeZone? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const action = body?.action;
  const setup = setupOf(user);
  const SCHEMAS = schemas(setup.stages);
  if (!SCHEMAS[action]) return fail('Unknown AI action.');
  const lead = await findLead(user, body.leadId);
  if (!lead) return fail('Lead not found.', 404);
  const notes = text(body.notes, 4000);
  if (action === 'tidy' && !notes) return fail('Write a few words about the call first.');

  const { rows: calls } = await query(
    'SELECT status, notes, next_call_at AS "nextCallAt", created_at AS "createdAt" FROM call_logs WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 12',
    [lead.id],
  );
  const timeZone = text(body.timeZone, 60) || 'Asia/Kolkata';
  const context = {
    now: new Date().toISOString(), callerTimeZone: timeZone, company: user.companyName, caller: user.name,
    stages: setup.stages.map(x => `${x.name} (${x.type})`),
    lead: { name: lead.name, phone: lead.phone, email: lead.email, status: lead.status, nextCallAt: lead.nextCallAt, details: lead.details, addedAt: lead.createdAt },
    callHistory: calls,
  };
  const ask = {
    brief: 'Brief me before I call this lead.',
    message: 'Write a WhatsApp follow-up message I can send this lead right now, based on where things stand.',
    tidy: `Here are my rough notes from the call I just finished:\n"""${notes}"""\nTidy them into a summary, pick the right outcome status, and suggest when to call back (in my time zone).`,
  }[action];

  const result = await askAI({
    personal: true,
    // The brief and tidied notes come in the caller's language; the WhatsApp draft stays in English (it goes to the customer).
    system: system(setup) + (action === 'message' ? '' : replyLanguageRule(user.language).replace('\n- ', '\n')), schema: SCHEMAS[action], maxTokens: 1500,
    messages: [{ role: 'user', content: `Lead data:\n${JSON.stringify(context, null, 1)}\n\n${ask}` }],
  });
  if (result) {
    if (action === 'tidy') {
      if (!stageNames(setup.stages).includes(result.status)) result.status = lead.status;
      const when = result.nextCallAt ? new Date(result.nextCallAt) : null;
      result.nextCallAt = when && !Number.isNaN(when.getTime()) ? when.toISOString() : null;
    }
    return json({ ...result, by: aiName() });
  }

  const fallback = action === 'brief' ? ruleBrief(lead, calls, setup)
    : action === 'message' ? { message: ruleMessage(lead, user.companyName, setup) }
      : ruleTidy(notes, lead, Number.isFinite(body.tzOffset) ? Math.max(-840, Math.min(840, body.tzOffset)) : -330, setup);
  const counts = { calls: calls.length, lastCallAt: calls[0]?.createdAt };
  return json({ ...fallback, ...(action === 'brief' ? { score: scoreLead({ ...lead, ...counts }, Date.now(), setup) } : {}), by: aiConfigured() ? 'rules-fallback' : 'rules' });
}, { requires: 'active' });
