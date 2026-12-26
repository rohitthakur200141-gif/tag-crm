import Anthropic from '@anthropic-ai/sdk';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { CHAT_BOT } from '@/lib/features';
import { MODEL, aiConfigured, aiName, claudeConfigured } from '@/lib/ai';
import { GeminiError, chatGemini, geminiPaid, makeVeil, teamNames } from '@/lib/gemini';
import {
  addReminder, agenda, bookVisit, cleanOffset, cleanZone, completeReminder, leadsNamedIn,
  parseWhen, searchLeads, setCallback, whenText,
} from '@/lib/agent';
import { setupOf, typeOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';
import { PERIODS, TOPICS, isReportQuestion, readQuestion, reportFacts } from '@/lib/ask-reports';
import { maskPhone } from '@/lib/permissions';
import { replyLanguageRule } from '@/lib/i18n/languages';

// Ask TAG chat. It answers questions and takes actions: reminders, callbacks, site visits.
// With ANTHROPIC_API_KEY set, Claude runs it with tools; with GEMINI_API_KEY, Gemini does; otherwise built-in rules do.

const systemFor = (setup, lang) => `You are Ask TAG, the AI assistant and robot inside TAG CRM, a calling CRM for sales teams in India.
This company works in ${setup.label.toLowerCase()}. Its lead stages are: ${setup.stages.map(x => x.name).join(', ')}. Its main meeting is called a ${setup.terms.meeting}.
You help callers and managers run their day: who to call today, which callbacks were missed, who on the team is calling,
and you take actions with your tools: set reminders, set callbacks, book ${setup.terms.meetings} (meetings), mark reminders done.
Rules:
- Use get_agenda for anything about today, missed callbacks, reminders, new leads or the team. Never invent leads, times or numbers.
- Use get_report for sales, profit or loss, pipeline, targets, calls over a period, conversions and lead sources ("what's my pipeline this month?"). Say money in Indian style (lakh, crore). A manager hears about the whole company; a caller about their own work.
- To act on a lead by name, use find_leads first. If several leads match, ask which one. If none match, say so.
- Times: the user's local time zone and current time are given. Convert "tomorrow 5 pm" etc. into an ISO 8601 time with the right offset. If no time is given for a reminder or callback, ask for one.
- After acting, confirm in one short sentence with the name and the time in plain words (for example "Done. I'll remind you to call Rahul tomorrow at 5 pm.").
- Replies are read aloud too: keep them short and natural, no markdown, no tables. Use short lists only when listing people.${replyLanguageRule(lang)}`;

const TOOLS = [
  { name: 'get_agenda', description: 'Today’s plan for the user (their own work): who to start with, callbacks due today, missed (overdue) callbacks, site visits, tasks, open reminders, support tickets, best new leads, and (for managers) each team member’s calls today and how long since their last call.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false, required: [] } },
  { name: 'find_leads', description: 'Find the user’s leads by name or phone number. Returns ids to use with the other tools.',
    input_schema: { type: 'object', properties: { query: { type: 'string', description: 'Name, part of a name, or phone digits.' } }, additionalProperties: false, required: ['query'] } },
  { name: 'add_reminder', description: 'Create a reminder that pops up and is spoken aloud at the given time.',
    input_schema: { type: 'object', additionalProperties: false, required: ['text', 'due_at', 'lead_id'], properties: {
      text: { type: 'string', description: 'What to remind about, e.g. "Call Rahul Chopra about the 3 BHK price".' },
      due_at: { type: 'string', description: 'ISO 8601 date-time with offset.' },
      lead_id: { type: 'string', description: 'The lead this is about, or an empty string.' } } } },
  { name: 'set_callback', description: 'Schedule the next call to a lead. It appears in the follow-ups list and alerts at that time.',
    input_schema: { type: 'object', additionalProperties: false, required: ['lead_id', 'at'], properties: {
      lead_id: { type: 'string' }, at: { type: 'string', description: 'ISO 8601 date-time with offset.' } } } },
  { name: 'book_site_visit', description: 'Book a meeting with a lead (site visit, demo, counselling session…: whatever this company calls it). Moves the lead to the meeting stage and adds a reminder an hour before to confirm.',
    input_schema: { type: 'object', additionalProperties: false, required: ['lead_id', 'at'], properties: {
      lead_id: { type: 'string' }, at: { type: 'string', description: 'ISO 8601 date-time with offset.' } } } },
  { name: 'get_report', description: 'Numbers for a period: sales won, profit or loss and target (months), open pipeline by stage, calls and connect rate, new and converted leads, lead sources, or the team right now.',
    input_schema: { type: 'object', additionalProperties: false, required: ['topic', 'period'], properties: {
      topic: { type: 'string', enum: TOPICS, description: 'overview for a general "how are we doing".' },
      period: { type: 'string', enum: PERIODS } } } },
  { name: 'complete_reminder', description: 'Mark one of the user’s reminders as done.',
    input_schema: { type: 'object', additionalProperties: false, required: ['reminder_id'], properties: { reminder_id: { type: 'string' } } } },
].map(t => ({ ...t, strict: true }));

const ref = l => ({ id: l.id, name: l.name, status: l.status, score: l.score ?? l.ai?.score, why: l.when ? `${l.status} · ${l.when}` : (l.why ?? l.ai?.reason) });

async function runTool(name, input, ctx) {
  const { user, offset, zone, touched } = ctx;
  const say = iso => whenText(iso, zone, offset);
  switch (name) {
    case 'get_agenda': {
      const a = await agenda(user, { offset, zone });
      ctx.agenda = a;
      const slim = l => ({ id: l.id, name: l.name, status: l.status, when: l.when, score: l.score, lastNote: l.lastNote, assignedTo: l.assignedTo });
      return { callsDoneToday: a.callsDoneToday, today: a.today.map(slim), missed: a.missed.map(slim), visits: a.visits.map(slim),
        reminders: a.reminders.map(r => ({ id: r.id, text: r.text, when: r.when, late: r.late, lead: r.leadName })),
        startWith: a.focus.map(f => ({ ...slim(f), why: f.reason })),
        tasks: a.tasks.map(t => ({ title: t.title, when: t.when, late: t.late, lead: t.leadName })), supportTickets: a.tickets,
        newLeadsWaiting: a.freshCount, bestNewLeads: a.fresh.slice(0, 5).map(slim),
        team: a.team?.map(m => ({ name: m.name, callsToday: m.calls, connected: m.connected, minutesSinceLastCall: m.idleMinutes, missedCallbacks: m.missed })) ?? 'Only managers see the team.' };
    }
    case 'find_leads': {
      const found = await searchLeads(user, input.query);
      found.forEach(l => touched.set(l.id, l));
      return found.map(l => ({ id: l.id, name: l.name, phone: user.perms.seePhones ? l.phone : maskPhone(l.phone), status: l.status, nextCallAt: l.nextCallAt && say(l.nextCallAt) }));
    }
    case 'add_reminder': {
      const r = await addReminder(user, { text: input.text, dueAt: input.due_at, leadId: input.lead_id || null });
      if (r.ok) { ctx.actions.push('reminder'); if (r.lead) touched.set(r.lead.id, r.lead); }
      return r.ok ? { done: true, when: say(r.dueAt) } : r;
    }
    case 'set_callback': {
      const r = await setCallback(user, { leadId: input.lead_id, at: input.at });
      if (r.ok) { ctx.actions.push('callback'); touched.set(r.lead.id, r.lead); }
      return r.ok ? { done: true, lead: r.lead.name, when: say(r.at) } : r;
    }
    case 'book_site_visit': {
      const r = await bookVisit(user, { leadId: input.lead_id, at: input.at });
      if (r.ok) { ctx.actions.push('visit'); touched.set(r.lead.id, r.lead); }
      return r.ok ? { done: true, lead: r.lead.name, when: say(r.at), reminder: 'one hour before' } : r;
    }
    case 'get_report': {
      const r = await reportFacts(user, { topic: input.topic, period: input.period });
      return r.facts;
    }
    case 'complete_reminder': {
      const r = await completeReminder(user, input.reminder_id);
      if (r.ok) ctx.actions.push('reminder');
      return r;
    }
    default: return { error: 'Unknown tool.' };
  }
}

// The time and who is asking, in front of the last question. named: false leaves the person and company out (free Gemini key).
function withContext(history, ctx, named = true) {
  const nowLocal = new Date().toLocaleString('en-IN', { timeZone: ctx.zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const sign = ctx.offset <= 0 ? '+' : '-';
  const abs = Math.abs(ctx.offset);
  const iso = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  const who = isAdmin(ctx.user) ? 'manager' : 'caller';
  return [
    ...history.slice(0, -1),
    { role: 'user', content: `[Now: ${nowLocal}, time zone ${ctx.zone} (UTC${iso}). User: ${named ? `${ctx.user.name}, ${who}, company ${ctx.user.companyName}` : who}.]\n\n${history.at(-1).content}` },
  ];
}

async function withGemini(history, ctx) {
  const setup = setupOf(ctx.user);
  let veil = null;
  if (!geminiPaid()) {
    const leads = (await Promise.all(history.map(m => leadsNamedIn(ctx.user, m.content)))).flat();
    veil = makeVeil([...leads.map(l => l.name), ...await teamNames(ctx.user)]);
  }
  return chatGemini({
    system: systemFor(setup, ctx.user.language), history: withContext(history, ctx, !veil), tools: TOOLS, veil,
    runTool: (name, input) => runTool(name, input, ctx),
  });
}

async function withClaude(history, ctx) {
  const client = new Anthropic();
  const messages = withContext(history, ctx);
  for (let turn = 0; turn < 8; turn++) {
    const response = await client.beta.messages.create({
      model: MODEL, max_tokens: 4000, system: systemFor(setupOf(ctx.user), ctx.user.language), tools: TOOLS, messages,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low' },
    });
    if (response.stop_reason === 'refusal') return null;
    messages.push({ role: 'assistant', content: response.content });
    const calls = response.content.filter(b => b.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || !calls.length) {
      return response.content.filter(b => b.type === 'text').map(b => b.text).join('').trim() || null;
    }
    const results = [];
    for (const call of calls) {
      let output;
      try { output = await runTool(call.name, call.input ?? {}, ctx); } catch (e) { console.error(e); output = { error: 'That did not work.' }; }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(output), ...(output?.error ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
  }
  return 'Sorry, that took too many steps. Please try again in simpler words.';
}

// ---------- built-in rules (no Claude key) ----------

const lastDigits = p => String(p).replace(/\D/g, '').slice(-4);
const whichOne = many => `I found ${many.length} leads with that name: ${many.map(l => `${l.name} (number ending ${lastDigits(l.phone)})`).join(', ')}. Say it again with the last digits, for example "${many[0].name.split(' ')[0]} ${lastDigits(many[0].phone)}".`;

// "remind me in 2 minutes to check email" → "Check email"
const TIME_WORDS = /\b(in\s+(\d+(\.\d+)?|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|half an?)\s*(min(ute)?s?|hours?|hrs?|days?)|(at\s+)?\d{1,2}([:.]\d{2})?\s*(am|pm|a\.m\.|p\.m\.)|at\s+\d{1,2}([:.]\d{2})?|day after tomorrow|tomorrow|tmrw|today|tonight|this (morning|afternoon|evening|weekend)|next week|(on\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(in the\s+)?(morning|afternoon|evening|noon))\b/gi;
function reminderText(question) {
  return question.replace(/^.*?\bremind(er)?\s*(me|us)?\s*/i, '').replace(TIME_WORDS, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^(to|about|that|of)\s+/i, '').replace(/\s+(on|at|by)$/i, '').replace(/[.?!]+$/, '').trim();
}

const listOf = ls => ls.slice(0, 6).map(ref);
const stripLead = (t, lead) => (lead ? t.replace(new RegExp(lead.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), lead.name) : t);

async function pickLead(user, question) {
  const found = await leadsNamedIn(user, question);
  if (!found.length) return { none: true };
  let exact = found.filter(l => l.name.length === found[0].name.length);
  const digits = question.match(/\d{3,}/g)?.find(d => exact.some(l => l.phone.replace(/\D/g, '').endsWith(d)));
  if (digits) exact = exact.filter(l => l.phone.replace(/\D/g, '').endsWith(digits));
  if (exact.length > 1) return { many: exact.slice(0, 6).map(l => ({ ...l, ai: { ...l.ai, reason: `Number ending ${lastDigits(l.phone)}` } })) };
  return { lead: found[0] };
}

async function withRules(question, ctx) {
  const { user, offset, zone } = ctx;
  const q = question.toLowerCase();
  const say = iso => whenText(iso, zone, offset);
  const when = parseWhen(question, offset);
  const { stages, terms } = setupOf(user);
  const meeting = terms.meeting, Meeting = terms.Meeting;

  // Actions first.
  if (/\bremind\b|\breminder\b.*\b(at|in|tomorrow|today|on)\b/.test(q) && !/\b(my|show|list|what)\b.*reminders/.test(q)) {
    const { lead, many } = await pickLead(user, question);
    if (many) return { reply: whichOne(many), leads: listOf(many) };
    const at = when ?? new Date(Date.now() + 36e5);
    let what = reminderText(question);
    if (!what) what = lead ? `Call ${lead.name}` : 'Check TAG CRM';
    what = stripLead(what.charAt(0).toUpperCase() + what.slice(1), lead);
    const r = await addReminder(user, { text: what, dueAt: at.toISOString(), leadId: lead?.id });
    if (!r.ok) return { reply: r.error, leads: [] };
    ctx.actions.push('reminder');
    return { reply: `Done. I'll remind you ${say(r.dueAt)}: ${what}.${when ? '' : ' You didn’t say when, so I set it for an hour from now.'}`, leads: lead ? [ref({ ...lead, when: say(r.dueAt) })] : [] };
  }
  if (/\b(schedule|book|fix|arrange|set( up)?|plan)\b.*\b(meeting|site visit|visit|appointment|demo)\b|\b(meeting|site visit)\b.*\bwith\b/.test(q)) {
    const { lead, many, none } = await pickLead(user, question);
    if (many) return { reply: whichOne(many), leads: listOf(many) };
    if (none) return { reply: `Who is the ${meeting} with? Say the lead’s name, for example: book a ${meeting} with Aarav tomorrow at 11 am.`, leads: [] };
    if (!when) return { reply: `When should I book the ${meeting} with ${lead.name}? For example, Sunday at 11 am.`, leads: [ref(lead)] };
    const r = await bookVisit(user, { leadId: lead.id, at: when.toISOString() });
    if (!r.ok) return { reply: r.error, leads: [] };
    ctx.actions.push('visit');
    return { reply: `Booked. ${Meeting} with ${lead.name} ${say(r.at)}. I'll remind you an hour before to confirm it.`, leads: [ref({ ...lead, status: r.status, when: say(r.at) })] };
  }
  if (when && /\b(call|ring|phone|follow ?up|callback|call back)\b/.test(q) && !/\bwho\b|\bwhom\b/.test(q)) {
    const { lead, many, none } = await pickLead(user, question);
    if (many) return { reply: whichOne(many), leads: listOf(many) };
    if (!none) {
      const r = await setCallback(user, { leadId: lead.id, at: when.toISOString() });
      if (!r.ok) return { reply: r.error, leads: [] };
      ctx.actions.push('callback');
      return { reply: `Done. Callback with ${lead.name} set for ${say(r.at)}. I'll alert you when it's time.`, leads: [ref({ ...lead, status: r.status, when: say(r.at) })] };
    }
  }

  // Questions. Report questions ("pipeline this month", "how many calls this week") first.
  if (isReportQuestion(q)) {
    const r = await reportFacts(user, readQuestion(q));
    return { reply: r.say, leads: [] };
  }
  const a = await agenda(user, { offset, zone });
  ctx.agenda = a;
  if (/\b(miss|missed|missing|overdue|pending|late|forgot|skipped)\b/.test(q)) {
    if (!a.missed.length) return { reply: 'You haven’t missed any callbacks. Well done!', leads: [] };
    return { reply: `You missed ${a.missed.length} callback${a.missed.length === 1 ? '' : 's'}. Call ${a.missed.length === 1 ? 'this one' : 'these'} first:`, leads: listOf(a.missed) };
  }
  if (/\b(anyone|anybody|team|who is calling|who's calling|activity|idle|agents?|callers?|staff)\b/.test(q)) {
    if (!a.team) return { reply: isAdmin(user) ? `Team activity is part of the ${PLAN_NAMES.team} plan.` : 'Only managers can see team activity.', leads: [] };
    const lines = a.team.map(m => `${m.name}: ${m.calls} call${m.calls === 1 ? '' : 's'} today${m.active ? ', calling now' : m.idleMinutes === null ? ', no calls yet' : `, last call ${m.idleMinutes < 60 ? m.idleMinutes + ' min' : Math.round(m.idleMinutes / 60) + ' h'} ago`}${m.missed ? `, ${m.missed} missed` : ''}`);
    const active = a.team.filter(m => m.active).length;
    return { reply: `${active ? `${active} ${active === 1 ? 'person is' : 'people are'} calling right now.` : 'Nobody is on a call right now.'}\n${lines.join('\n')}`, leads: [] };
  }
  if (/\b(reminders?)\b/.test(q)) {
    if (!a.reminders.length) return { reply: 'You have no open reminders for today. Say "remind me to call Rahul at 5 pm" to add one.', leads: [] };
    return { reply: `Your reminders:\n${a.reminders.map(r => `${r.late ? 'Overdue: ' : ''}${r.text}, ${r.when}`).join('\n')}`, leads: [] };
  }
  if (/\b(today|agenda|plan|schedule|whom|who (do|should|to|must)|call list|my calls|briefing)\b/.test(q)) {
    const list = [...a.missed, ...a.today];
    const tasks = a.tasks.length ? `\nTasks: ${a.tasks.slice(0, 5).map(t => `${t.title} (${t.late ? 'overdue' : t.when})`).join(', ')}` : '';
    if (!list.length && tasks) return { reply: `No callbacks today.${tasks}`, leads: listOf(a.fresh) };
    if (!list.length) return { reply: a.freshCount ? `No callbacks today. Start with your best new leads:` : 'Nothing is scheduled today.', leads: listOf(a.fresh) };
    return { reply: `${a.today.length} call${a.today.length === 1 ? '' : 's'} planned today${a.missed.length ? ` and ${a.missed.length} missed from earlier (shown first)` : ''}${a.visits.length ? `, including ${a.visits.length} ${a.visits.length === 1 ? meeting : terms.meetings}` : ''}.${tasks}`, leads: listOf(list) };
  }
  if (/\b(hot|interested|warm|closing)\b/.test(q)) {
    const everyone = await agenda(user, { offset, zone, wide: true });
    const hot = [...everyone.today, ...everyone.fresh].filter(l => ['positive', 'meeting'].includes(typeOf(stages, l.status)));
    return hot.length ? { reply: 'Your hottest leads:', leads: listOf(hot) } : { reply: 'No one is marked interested yet. Keep calling!', leads: [] };
  }
  if (/\b(how (am i|are we|did)|stats|numbers|report|performance)\b/.test(q)) {
    return { reply: `You've logged ${a.callsDoneToday} call${a.callsDoneToday === 1 ? '' : 's'} today. ${a.today.length} more planned, ${a.missed.length} missed, ${a.freshCount} new leads waiting.`, leads: [] };
  }
  if (/\b(done|complete|finished)\b/.test(q) && a.reminders.length) {
    const r = a.reminders.find(x => q.includes((x.leadName || x.text).toLowerCase().split(' ')[0]));
    if (r) { await completeReminder(user, r.id); ctx.actions.push('reminder'); return { reply: `Marked done: ${r.text}.`, leads: [] }; }
  }
  return {
    reply: `Hi ${user.name.split(' ')[0]}! I can plan your day and take actions. Try:\n• Who do I call today?\n• What's my pipeline this month?\n• Who did I miss?\n• Is anyone calling?\n• Remind me to call Rahul at 5 pm\n• Book a ${meeting} with Aarav tomorrow 11 am\n• Call Ananya back on Monday evening`,
    leads: [],
  };
}

// POST /api/ai/chat { messages: [{ role, content }], tzOffset, tz }
export const POST = route(async ({ request, user }) => {
  if (!CHAT_BOT) return fail('The chat bot is switched off.', 404);
  const body = await readBody(request);
  const history = (Array.isArray(body?.messages) ? body.messages : [])
    .filter(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
    .slice(-12).map(m => ({ role: m.role, content: text(m.content, 2000) })).filter(m => m.content);
  while (history.length && history[0].role !== 'user') history.shift();
  if (history.at(-1)?.role !== 'user') return fail('Ask me something.');
  const ctx = { user, offset: cleanOffset(body.tzOffset), zone: cleanZone(body.tz || user.timeZone || 'Asia/Kolkata'), touched: new Map(), actions: [] };
  const acting = user.access.active;

  if (aiConfigured() && acting) {
    try {
      const reply = await (claudeConfigured() ? withClaude : withGemini)(history, ctx);
      if (reply) {
        // Buttons for leads the reply talks about.
        const pool = new Map(ctx.touched);
        if (ctx.agenda) for (const l of [...ctx.agenda.missed, ...ctx.agenda.today, ...ctx.agenda.fresh]) pool.set(l.id, l);
        const leads = [...pool.values()].filter(l => reply.includes(l.name)).slice(0, 6).map(ref);
        return json({ reply, leads, actions: ctx.actions, by: aiName() });
      }
    } catch (error) {
      if (!(error instanceof Anthropic.APIError) && !(error instanceof GeminiError)) throw error;
      console.error(`Ask TAG (${aiName()}) request failed:`, error.status, error.message);
      // Something was already saved before the AI stopped answering: the rules below must not do it a second time.
      if (ctx.actions.length) return json({ reply: 'Done, that is saved.', leads: [...ctx.touched.values()].slice(0, 6).map(ref), actions: ctx.actions, by: aiName() });
    }
  }
  const question = history.at(-1).content;
  if (!acting && /\bremind|book|schedule|call .* (at|tomorrow)/i.test(question)) return json({ reply: 'Your plan has ended, so I can’t make changes. Renew the plan to keep using reminders.', leads: [] });
  const result = await withRules(question, ctx);
  return json({ ...result, actions: ctx.actions, by: aiConfigured() ? 'rules-fallback' : 'rules' });
});
