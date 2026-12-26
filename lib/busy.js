import 'server-only';
import { NextResponse } from 'next/server';
import { query } from './db';
import { setupOf } from './industries';

// One person can't talk to two people at once: no two calls, meetings or visits of theirs may start at the same minute.
// Counted: open Call and Meeting tasks, callbacks on their leads, and booked visits. Not counted: other task types
// (sending a quote or an email), plain reminders, and "not picked up" retries, which are a list to work through, not a promise.
export const TALK_KINDS = ['call', 'meeting'];
const STEP = 10; // minutes between the free times it tries
const minute = d => Math.floor(new Date(d).getTime() / 6e4);

// What this person already has at that time, or null. `leadId`: the same customer is never a clash with themselves.
export async function findClash(user, { userId, at, leadId = null, taskId = null, visitId = null }) {
  const from = new Date(minute(at) * 6e4);
  if (!userId || from.getTime() < Date.now() - 6e4) return null;
  const retries = setupOf(user).stages.filter(s => s.type === 'noanswer').map(s => s.name);
  const { rows } = await query(
    `SELECT t.due_at AS at, t.kind AS kind, COALESCE(l.name, t.title) AS name, l.id IS NOT NULL AS lead
       FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id
      WHERE t.company_id = $1 AND t.user_id = $2 AND t.done_at IS NULL AND t.kind = ANY($5::text[]) AND t.due_at >= $3 AND t.due_at < $4
        AND ($6::uuid IS NULL OR t.lead_id IS DISTINCT FROM $6) AND ($7::uuid IS NULL OR t.id <> $7)
     UNION ALL
     SELECT l.next_call_at, 'callback', l.name, true FROM leads l
      WHERE l.company_id = $1 AND l.assigned_to = $2 AND l.next_call_at >= $3 AND l.next_call_at < $4
        AND NOT (l.status = ANY($9::text[])) AND ($6::uuid IS NULL OR l.id <> $6)
     UNION ALL
     SELECT v.scheduled_at, 'visit', l.name, true FROM site_visits v JOIN leads l ON l.id = v.lead_id
      WHERE v.company_id = $1 AND v.user_id = $2 AND v.status = 'scheduled' AND v.scheduled_at >= $3 AND v.scheduled_at < $4
        AND ($6::uuid IS NULL OR v.lead_id <> $6) AND ($8::uuid IS NULL OR v.id <> $8)
      ORDER BY 1`,
    [user.companyId, userId, from, new Date(from.getTime() + 864e5), TALK_KINDS, leadId, taskId, visitId, retries]);
  const hit = rows.find(r => minute(r.at) === minute(from));
  if (!hit) return null;
  const taken = new Set(rows.map(r => minute(r.at)));
  let free = minute(from) + STEP;
  while (taken.has(free)) free += STEP;
  const { rows: [who] } = await query('SELECT name FROM users WHERE id = $1 AND company_id = $2', [userId, user.companyId]);
  return { kind: hit.kind, name: hit.name, lead: hit.lead, at: from.toISOString(), nextFree: new Date(free * 6e4).toISOString(), person: userId === user.id ? null : who?.name ?? null };
}

export function clashMessage(user, c) {
  const zone = user.timeZone || 'Asia/Kolkata';
  const day = new Date(c.at).toLocaleString('en-IN', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const free = new Date(c.nextFree).toLocaleString('en-IN', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
  const what = c.kind === 'visit' ? `a ${setupOf(user).terms.meeting} with ${c.name}` : c.kind === 'callback' ? `a call with ${c.name}` : `a ${c.kind}${c.lead ? ' with' : ':'} ${c.name}`;
  return `${c.person ? `${c.person} already has` : 'You already have'} ${what} at this time (${day}). Next free time: ${free}.`;
}

// 409 with the clash, so the form can offer the next free time in one tap.
export const clashResponse = (user, clash) => NextResponse.json({ error: clashMessage(user, clash), clash }, { status: 409 });
