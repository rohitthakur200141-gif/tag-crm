import 'server-only';
import { startRetries } from './retry';
import { clashMessage, findClash } from './busy';
import { query } from './db';
import { isAdmin, leadsOthers, seesAll, visibleIds } from './auth';
import { LEAD_COLUMNS, maskLeads } from './leads';
import { scoreLead } from './ai';
import { CLOSED_TYPES, firstOfType, namesOfType, setupOf, typeOf } from './industries';
import { fireAutomations } from './automations';

// Ask TAG's working knowledge: today's plan, missed callbacks, reminders, team activity,
// and the actions it may take (reminders, callbacks, site visits). Used by the chat
// (with or without Claude), the Today view, the morning briefing and the alerts.

const MISSED_AFTER = 15 * 6e4; // a callback is "missed" 15 minutes after its time

// ---------- time ----------

// offset: the caller's Date#getTimezoneOffset() in minutes (India is -330).
export const cleanOffset = v => (Number.isFinite(Number(v)) ? Math.max(-840, Math.min(840, Number(v))) : -330);
export function cleanZone(zone) {
  try { new Intl.DateTimeFormat('en-IN', { timeZone: zone }); return zone; } catch { return 'Asia/Kolkata'; }
}

export function dayBounds(offset, now = Date.now()) {
  const local = new Date(now - offset * 6e4);
  local.setUTCHours(0, 0, 0, 0);
  const start = new Date(local.getTime() + offset * 6e4);
  return { start, end: new Date(start.getTime() + 864e5) };
}

export const timeText = (iso, zone) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
export function whenText(iso, zone, offset) {
  const { start } = dayBounds(offset);
  const t = new Date(iso).getTime();
  const day = Math.floor((t - start.getTime()) / 864e5);
  const at = timeText(iso, zone);
  if (day === 0) return `today at ${at}`;
  if (day === 1) return `tomorrow at ${at}`;
  if (day === -1) return `yesterday at ${at}`;
  return new Date(iso).toLocaleString('en-IN', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5, an: 1, a: 1 };

// "tomorrow 5 pm", "in 2 hours", "at 11:30", "monday evening", "this weekend" → Date, in the caller's time.
export function parseWhen(input, offset, now = Date.now()) {
  const t = ` ${String(input).toLowerCase()} `;
  const rel = t.match(/\bin\s+(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|half an?)\s*(min(?:ute)?s?|hours?|hrs?|days?)\b/);
  if (rel) {
    const n = Number(rel[1]) || WORD_NUM[rel[1].split(' ')[0]] || 1;
    const unit = rel[2].startsWith('min') ? 6e4 : rel[2].startsWith('d') ? 864e5 : 36e5;
    return new Date(now + n * unit);
  }
  const local = new Date(now - offset * 6e4);
  const make = (days, h, m = 0) => { const d = new Date(local); d.setUTCDate(local.getUTCDate() + days); d.setUTCHours(h, m, 0, 0); return new Date(d.getTime() + offset * 6e4); };

  let hour = null, minute = 0;
  const clock = t.match(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/) || t.match(/\bat\s+(\d{1,2})(?:[:.](\d{2}))?\b/);
  if (clock) {
    hour = Number(clock[1]) % 24; minute = Number(clock[2] || 0);
    const mer = clock[3]?.[0];
    if (mer === 'p' && hour < 12) hour += 12;
    if (mer === 'a' && hour === 12) hour = 0;
    if (!mer && hour >= 1 && hour <= 7) hour += 12; // "at 5" during work hours means 5 pm
  } else if (/\bnoon\b/.test(t)) hour = 12;
  else if (/\bmorning\b/.test(t)) hour = 10;
  else if (/\bafternoon\b/.test(t)) hour = 15;
  else if (/\b(evening|tonight)\b/.test(t)) hour = 18;

  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const named = days.findIndex(d => t.includes(d));
  let dayAhead = null;
  if (/day after tomorrow/.test(t)) dayAhead = 2;
  else if (/\btomorrow\b|\btmrw\b|\bkal\b/.test(t)) dayAhead = 1;
  else if (/\btoday\b|\btonight\b|\baaj\b/.test(t)) dayAhead = 0;
  else if (named >= 0) dayAhead = ((named - local.getUTCDay() + 7) % 7) || 7;
  else if (/\bnext week\b/.test(t)) dayAhead = 7;
  else if (/\bweekend\b/.test(t)) dayAhead = ((6 - local.getUTCDay() + 7) % 7) || 7;

  if (dayAhead === null && hour === null) return null;
  if (dayAhead === null) {
    const today = make(0, hour, minute);
    return today.getTime() > now ? today : make(1, hour, minute);
  }
  return make(dayAhead, hour ?? 11, minute);
}

// ---------- data ----------

async function leadsFor(user) {
  const { rows } = await query(
    `SELECT ${LEAD_COLUMNS},
        (SELECT count(*)::int FROM call_logs c WHERE c.lead_id = l.id) AS calls,
        (SELECT max(c.created_at) FROM call_logs c WHERE c.lead_id = l.id) AS "lastCallAt",
        (SELECT c.notes FROM call_logs c WHERE c.lead_id = l.id AND c.notes <> '' ORDER BY c.created_at DESC LIMIT 1) AS "lastNote"
       FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.company_id = $1 AND ($2 OR l.assigned_to = ANY($3::uuid[])) AND l.anonymised_at IS NULL
      LIMIT 5000`,
    [user.companyId, seesAll(user), visibleIds(user)],
  );
  const now = Date.now();
  const setup = setupOf(user);
  for (const l of rows) { l.ai = scoreLead(l, now, setup); l.stageType = typeOf(setup.stages, l.status); }
  return rows;
}

export async function openReminders(user, before) {
  const { rows } = await query(
    `SELECT r.id, r.text, r.due_at AS "dueAt", r.lead_id AS "leadId", l.name AS "leadName", l.phone AS "leadPhone"
       FROM reminders r LEFT JOIN leads l ON l.id = r.lead_id
      WHERE r.user_id = $1 AND r.company_id = $2 AND r.done_at IS NULL AND ($3::timestamptz IS NULL OR r.due_at < $3)
      ORDER BY r.due_at LIMIT 200`,
    [user.id, user.companyId, before ?? null],
  );
  return rows;
}

async function teamToday(user, start) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.role,
        (SELECT count(*)::int FROM call_logs c WHERE c.user_id = u.id AND c.created_at >= $2) AS calls,
        (SELECT count(*)::int FROM call_logs c WHERE c.user_id = u.id AND c.created_at >= $2
            AND NOT (c.status = ANY($3::text[]))) AS connected,
        (SELECT max(c.created_at) FROM call_logs c WHERE c.user_id = u.id) AS "lastCallAt",
        (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id AND l.next_call_at < now() - interval '15 minutes'
            AND NOT (l.status = ANY($4::text[]))) AS missed
       FROM users u WHERE u.company_id = $1 AND u.active AND ($5 OR u.id = ANY($6::uuid[])) ORDER BY u.created_at`,
    [user.companyId, start, namesOfType(setupOf(user).stages, 'new', 'noanswer', 'invalid'), namesOfType(setupOf(user).stages, ...CLOSED_TYPES), seesAll(user), visibleIds(user)],
  );
  const now = Date.now();
  return rows.map(m => {
    const idleMin = m.lastCallAt ? Math.round((now - new Date(m.lastCallAt).getTime()) / 6e4) : null;
    return { ...m, idleMinutes: idleMin, active: idleMin !== null && idleMin <= 30 };
  });
}

const brief = (l, zone, offset) => ({
  id: l.id, name: l.name, phone: l.phone, status: l.status, meeting: l.stageType === 'meeting', score: l.ai.score, why: l.ai.reason,
  nextCallAt: l.nextCallAt, when: l.nextCallAt ? whenText(l.nextCallAt, zone, offset) : null,
  assignedTo: l.assignedName, lastNote: l.lastNote?.slice(0, 160) ?? null, details: l.details,
});

// What the signed-in person must do today besides calling leads: their tasks, the visits they host, their support tickets.
async function otherWork(user, end, now) {
  const [tasks, visits, tickets] = await Promise.all([
    query(`SELECT t.id, t.title, t.kind, t.due_at AS "dueAt", t.lead_id AS "leadId", l.name AS "leadName"
             FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id
            WHERE t.user_id = $1 AND t.company_id = $2 AND t.done_at IS NULL AND t.due_at < $3 ORDER BY t.due_at LIMIT 100`, [user.id, user.companyId, end]),
    query(`SELECT v.lead_id AS "leadId", v.scheduled_at AS "at", l.name, l.status FROM site_visits v JOIN leads l ON l.id = v.lead_id
            WHERE v.user_id = $1 AND v.company_id = $2 AND v.status = 'scheduled' AND v.scheduled_at >= $4 AND v.scheduled_at < $3
            ORDER BY v.scheduled_at LIMIT 50`, [user.id, user.companyId, end, new Date(now - MISSED_AFTER)]),
    query(`SELECT count(*)::int AS open, (count(*) FILTER (WHERE priority = 'urgent'))::int AS urgent FROM tickets
            WHERE assigned_to = $1 AND company_id = $2 AND status IN ('open', 'in_progress')`, [user.id, user.companyId]),
  ]);
  return { tasks: tasks.rows, visits: visits.rows, tickets: tickets.rows[0] };
}

// Who to call first: missed callbacks, new leads, and good leads nobody planned a next step for. Ordered by the AI score,
// moved up or down by the chance of converting the caller set.
function startWith(leads, now) {
  const rank = l => l.ai.score + (l.chance == null ? 0 : (l.chance - 50) / 2) + (l.late ? 25 : 0);
  const why = l => (l.late ? 'missed callback' : l.chance >= 60 ? `${l.chance}% chance of converting` : l.ai.reason);
  return leads
    .map(l => ({ ...l, late: Boolean(l.nextCallAt) && new Date(l.nextCallAt).getTime() < now - MISSED_AFTER }))
    .filter(l => l.late || (!l.nextCallAt && ((l.stageType === 'new' && !l.calls) || (l.stageType === 'positive' && (!l.lastCallAt || now - new Date(l.lastCallAt).getTime() > 864e5)))))
    .sort((a, b) => rank(b) - rank(a)).slice(0, 3).map(l => ({ lead: l, why: why(l) }));
}

// Everything Ask TAG needs to plan the signed-in person's own day: their leads (and unassigned ones for owners and admins),
// tasks, visits, reminders and tickets. What the rest of the team is doing is in `team`. wide: every lead they can see.
export async function agenda(user, { offset, zone, wide = false }) {
  const now = Date.now();
  const { start, end } = dayBounds(offset, now);
  const all = await leadsFor(user);
  const rows = maskLeads(user, wide ? all : all.filter(l => l.assignedTo === user.id || (!l.assignedTo && seesAll(user))));
  const { terms } = setupOf(user);
  const open = rows.filter(l => !CLOSED_TYPES.includes(l.stageType));
  const work = await otherWork(user, end, now);
  const scheduled = open.filter(l => l.nextCallAt && new Date(l.nextCallAt).getTime() < end.getTime())
    .sort((a, b) => new Date(a.nextCallAt) - new Date(b.nextCallAt));
  const missed = scheduled.filter(l => new Date(l.nextCallAt).getTime() < now - MISSED_AFTER);
  const today = scheduled.filter(l => new Date(l.nextCallAt).getTime() >= now - MISSED_AFTER);
  // Meetings: from the visit planner, plus leads in a meeting stage with a time today.
  const planned = work.visits.map(v => ({ id: v.leadId, name: v.name, status: v.status, meeting: true, nextCallAt: v.at, when: whenText(v.at, zone, offset) }));
  const visits = [...planned, ...today.filter(l => l.stageType === 'meeting' && !planned.some(v => v.id === l.id)).map(l => brief(l, zone, offset))]
    .sort((a, b) => new Date(a.nextCallAt) - new Date(b.nextCallAt));
  const fresh = open.filter(l => l.stageType === 'new' && !l.calls).sort((a, b) => b.ai.score - a.ai.score);
  const reminders = (await openReminders(user, end)).map(({ leadPhone, ...r }) => ({ ...r, when: whenText(r.dueAt, zone, offset), late: new Date(r.dueAt).getTime() < now }));
  const tasks = work.tasks.map(t => ({ ...t, when: whenText(t.dueAt, zone, offset), late: new Date(t.dueAt).getTime() < now }));

  const { rows: [mine] } = await query(
    `SELECT count(*)::int AS calls FROM call_logs WHERE user_id = $1 AND created_at >= $2`, [user.id, start]);
  const team = leadsOthers(user) && user.access.features.team ? await teamToday(user, start) : null;

  return {
    now: new Date(now).toISOString(), zone, firstName: user.name.split(' ')[0], userId: user.id,
    meetingWord: terms.meeting, meetingsWord: terms.meetings,
    callsDoneToday: mine.calls,
    focus: startWith(open, now).map(f => ({ ...brief(f.lead, zone, offset), reason: f.why })),
    today: today.map(l => brief(l, zone, offset)),
    visits,
    missed: missed.map(l => brief(l, zone, offset)),
    fresh: fresh.slice(0, 10).map(l => brief(l, zone, offset)),
    freshCount: fresh.length,
    tasks,
    tickets: work.tickets,
    reminders,
    team,
  };
}

const names = list => {
  const n = list.map(x => x.name ?? x);
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`;
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const spoken = when => when.replace('today ', '');
const noStop = text => String(text).replace(/[\s.!?]+$/, '');

// The spoken plan. Written to be read aloud: short sentences, no symbols.
// afterClip: the company's recorded greeting plays first, so the spoken part skips "Good morning".
export function briefingScript(a, hour, { afterClip = false } = {}) {
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const parts = [afterClip ? `${a.firstName}, here is your plan for today.` : `${hello} ${a.firstName}. Here is your plan for today.`];
  const calls = a.today.filter(l => !l.meeting);
  const late = a.tasks.filter(t => t.late).length;
  // "Neha booked a site visit for you": the visit itself is already in the plan.
  const reminders = a.reminders.filter(r => !a.visits.some(v => v.id === r.leadId));
  const counts = [
    a.missed.length && plural(a.missed.length, 'missed callback'),
    calls.length && `${plural(calls.length, 'call')} to make`,
    a.visits.length && plural(a.visits.length, a.meetingWord ?? 'site visit'),
    a.tasks.length && `${plural(a.tasks.length, 'task')}${late ? ` with ${late} overdue` : ''}`,
    reminders.length && plural(reminders.length, 'reminder'),
    a.freshCount && plural(a.freshCount, 'new lead'),
  ].filter(Boolean);
  if (counts.length) parts.push(`You have ${names(counts)}.`);
  else parts.push('Your schedule is clear.');
  if (a.focus.length) parts.push(`Start with ${a.focus.map(f => `${f.name}, ${noStop(f.reason).split(',')[0].replace('%', ' percent').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}`).join('. Then ')}.`);
  if (calls.length) parts.push(`Calls: ${calls.slice(0, 4).map(l => `${l.name} ${spoken(l.when)}`).join(', ')}${calls.length > 4 ? `, and ${calls.length - 4} more` : ''}.`);
  if (a.visits.length) parts.push(`${a.visits.length === 1 ? 'Your' : 'Your first'} ${a.meetingWord ?? 'site visit'} is with ${a.visits[0].name} ${spoken(a.visits[0].when)}. Call before you go, to confirm.`);
  if (a.tasks.length) parts.push(`Tasks: ${a.tasks.slice(0, 3).map(t => `${noStop(t.title)}, ${t.late ? 'overdue' : spoken(t.when)}`).join('. ')}${a.tasks.length > 3 ? `. And ${a.tasks.length - 3} more` : ''}.`);
  if (reminders.length) parts.push(`Reminders: ${reminders.slice(0, 3).map(r => `${noStop(r.text)}, ${spoken(r.when)}`).join('. ')}.`);
  if (a.tickets?.open) parts.push(`${plural(a.tickets.open, 'support ticket')} ${a.tickets.open === 1 ? 'is' : 'are'} waiting for you${a.tickets.urgent ? `, ${a.tickets.urgent} urgent` : ''}.`);
  if (a.team) {
    const others = a.team.filter(m => m.id !== a.userId);
    const behind = others.filter(m => m.missed).sort((x, y) => y.missed - x.missed);
    if (behind.length) parts.push(`In your team, ${behind.slice(0, 2).map(m => `${m.name} has ${plural(m.missed, 'missed callback')}`).join(' and ')}.`);
    const quiet = others.filter(m => !m.calls);
    if (hour >= 11 && quiet.length && quiet.length <= 4) parts.push(`${names(quiet)} ${quiet.length === 1 ? 'has' : 'have'} not made a call yet today.`);
  }
  parts.push(counts.length ? 'Let’s close some deals!' : 'Import some leads and I will plan your calls.');
  return parts.join(' ');
}

// ---------- finding leads by name ----------

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

// Leads whose name appears in the text: full names first, then a unique first name.
export async function leadsNamedIn(user, text) {
  const rows = await leadsFor(user);
  const t = ` ${norm(text)} `;
  const full = rows.filter(l => norm(l.name).length > 2 && t.includes(` ${norm(l.name)} `));
  if (full.length) return full.sort((a, b) => b.name.length - a.name.length);
  const firsts = rows.filter(l => { const f = norm(l.name).split(' ')[0]; return f.length > 2 && t.includes(` ${f} `); });
  return firsts;
}

export async function searchLeads(user, name) {
  const q = norm(name);
  if (!q) return [];
  const rows = await leadsFor(user);
  return rows.filter(l => norm(l.name).includes(q) || q.split(' ').every(w => norm(l.name).includes(w)) || l.phone.replace(/\D/g, '').endsWith(q.replace(/\D/g, '') || '#'))
    .slice(0, 8);
}

// ---------- actions ----------

async function ownLead(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const { rows: [lead] } = await query(
    'SELECT id, name, status, phone, assigned_to AS "assignedTo" FROM leads WHERE id = $1 AND company_id = $2 AND ($3 OR assigned_to = ANY($4::uuid[]))',
    [id, user.companyId, seesAll(user), visibleIds(user)]);
  return lead ?? null;
}

function future(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return { error: 'That time is not valid.' };
  if (d.getTime() < Date.now() - 6e4) return { error: 'That time has already passed.' };
  if (d.getTime() > Date.now() + 366 * 864e5) return { error: 'That is more than a year away.' };
  return { date: d };
}

export async function addReminder(user, { text, dueAt, leadId }) {
  const words = String(text ?? '').trim().slice(0, 300);
  if (!words) return { ok: false, error: 'What should I remind you about?' };
  const when = future(dueAt);
  if (when.error) return { ok: false, error: when.error };
  const lead = leadId ? await ownLead(user, leadId) : null;
  if (leadId && !lead) return { ok: false, error: 'I could not find that lead.' };
  const { rows: [r] } = await query(
    `INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, $5) RETURNING id, due_at AS "dueAt"`,
    [user.companyId, user.id, lead?.id ?? null, words, when.date]);
  return { ok: true, reminderId: r.id, dueAt: r.dueAt, lead: lead && { id: lead.id, name: lead.name } };
}

export async function setCallback(user, { leadId, at }) {
  const lead = await ownLead(user, leadId);
  if (!lead) return { ok: false, error: 'I could not find that lead.' };
  const when = future(at);
  if (when.error) return { ok: false, error: when.error };
  const clash = await findClash(user, { userId: lead.assignedTo ?? user.id, at: when.date, leadId: lead.id });
  if (clash) return { ok: false, error: clashMessage(user, clash) };
  const { stages } = setupOf(user);
  const later = firstOfType(stages, 'later');
  const status = later && ['new', 'noanswer'].includes(typeOf(stages, lead.status)) ? later : lead.status;
  await query('UPDATE leads SET next_call_at = $3, status = $4, updated_at = now() WHERE id = $1 AND company_id = $2',
    [lead.id, user.companyId, when.date, status]);
  if (status !== lead.status) fireAutomations(user.companyId, 'stage_changed', { leadId: lead.id, data: { from: lead.status, to: status } });
  return { ok: true, lead: { id: lead.id, name: lead.name }, at: when.date.toISOString(), status };
}

export async function bookVisit(user, { leadId, at }) {
  const lead = await ownLead(user, leadId);
  if (!lead) return { ok: false, error: 'I could not find that lead.' };
  const when = future(at);
  if (when.error) return { ok: false, error: when.error };
  const clash = await findClash(user, { userId: lead.assignedTo ?? user.id, at: when.date, leadId: lead.id });
  if (clash) return { ok: false, error: clashMessage(user, clash) };
  const { stages, terms } = setupOf(user);
  const meetingStage = firstOfType(stages, 'meeting') ?? lead.status;
  await query(`UPDATE leads SET status = $4, next_call_at = $3, updated_at = now() WHERE id = $1 AND company_id = $2`,
    [lead.id, user.companyId, when.date, meetingStage]);
  if (meetingStage !== lead.status) fireAutomations(user.companyId, 'stage_changed', { leadId: lead.id, data: { from: lead.status, to: meetingStage } });
  // A heads-up an hour before, so someone confirms the visit by phone.
  const before = new Date(when.date.getTime() - 36e5);
  if (before.getTime() > Date.now()) {
    await query(`INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, $5)`,
      [user.companyId, user.id, lead.id, `Confirm the ${terms.meeting} with ${lead.name}`, before]);
  }
  return { ok: true, lead: { id: lead.id, name: lead.name }, at: when.date.toISOString(), status: meetingStage };
}

export async function completeReminder(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return { ok: false, error: 'Reminder not found.' };
  const { rowCount } = await query('UPDATE reminders SET done_at = now() WHERE id = $1 AND user_id = $2 AND done_at IS NULL', [id, user.id]);
  return rowCount ? { ok: true } : { ok: false, error: 'Reminder not found.' };
}

// Things that became due in the last few minutes: open reminders and callbacks.
export async function dueNow(user, windowMinutes = 10) {
  const since = new Date(Date.now() - windowMinutes * 6e4);
  await startRetries(user.companyId);
  const { rows: reminders } = await query(
    `SELECT r.id, r.text, r.due_at AS "dueAt", r.lead_id AS "leadId", l.name AS "leadName"
       FROM reminders r LEFT JOIN leads l ON l.id = r.lead_id
      WHERE r.user_id = $1 AND r.done_at IS NULL AND r.due_at <= now() AND r.due_at > $2 ORDER BY r.due_at`,
    [user.id, since]);
  const { rows: callbacks } = await query(
    `SELECT l.id, l.name, l.phone, l.status, l.next_call_at AS "nextCallAt" FROM leads l
      WHERE l.company_id = $1 AND (l.assigned_to = $2 OR (l.assigned_to IS NULL AND $4)) AND l.next_call_at <= now() AND l.next_call_at > $3
        AND NOT (l.status = ANY($5::text[])) ORDER BY l.next_call_at`,
    [user.companyId, user.id, since, isAdmin(user), namesOfType(setupOf(user).stages, ...CLOSED_TYPES)]);
  const { rows: tasks } = await query(
    `SELECT t.id, t.title, t.kind, t.due_at AS "dueAt", t.lead_id AS "leadId", l.name AS "leadName"
       FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id
      WHERE t.user_id = $1 AND t.done_at IS NULL AND t.due_at <= now() AND t.due_at > $2 ORDER BY t.due_at`,
    [user.id, since]);
  const setup = setupOf(user);
  for (const c of callbacks) c.meeting = typeOf(setup.stages, c.status) === 'meeting';
  return { reminders, callbacks: maskLeads(user, callbacks), tasks, meetingWord: setup.terms.meeting };
}
