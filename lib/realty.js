import 'server-only';
import { query, transaction } from './db';
import { isAdmin, seesAll, visibleIds, leadsOthers } from './auth';
import { text } from './api';
import { isId } from './sales';
import { dealSetupOf, parseMoney } from './deals';
import { PAYMENT_MODES } from './invoicing';
import { CLOSED_TYPES, firstOfType, setupOf, typeOf } from './industries';
import { nextNumber, recordPayment } from './after-sale';
import { fireWebhooks } from './webhooks';
import { FACINGS, HOLD_HOURS, VISIT_STATUS, bookingTotals, unitName } from './realty-kinds';
import { sendToLead, leadForSending, findTemplate } from './messaging';
import { isConnected, loadChannel } from './channels';
import { fireAutomations } from './automations';
import { parsePin } from './field-kinds';

// Real estate extras: inventory (projects → towers → units), holds, site visits, channel partners and bookings.
// Everyone in the company sees the inventory; only admins change it. Visits follow the lead's visibility.

const r2 = n => Math.round(n * 100) / 100;

// ---------- inventory ----------
// A hold that ran out (or whose lead was deleted) counts as available straight away; the scheduler tidies it up.
export const EFFECTIVE = `(CASE WHEN u.status = 'hold' AND (u.hold_until < now() OR u.hold_lead_id IS NULL) THEN 'available' ELSE u.status END)`;
const UNIT_COLUMNS = `u.id, u.project_id AS "projectId", u.tower_id AS "towerId", t.name AS "towerName", u.floor, u.number, u.kind,
  u.carpet::float8 AS carpet, u.price::float8 AS price, u.facing, u.note, ${EFFECTIVE} AS status,
  CASE WHEN ${EFFECTIVE} = 'hold' THEN u.hold_lead_id END AS "holdLeadId", CASE WHEN ${EFFECTIVE} = 'hold' THEN hl.name END AS "holdLeadName",
  CASE WHEN ${EFFECTIVE} = 'hold' THEN u.hold_until END AS "holdUntil", CASE WHEN ${EFFECTIVE} = 'hold' THEN hb.name END AS "holdByName",
  CASE WHEN ${EFFECTIVE} = 'hold' THEN u.hold_by END AS "holdBy",
  b.id AS "bookingId", b.number AS "bookingNumber", b.deal_id AS "dealId", (b.buyers -> 0 ->> 'name') AS "buyerName"`;
const UNIT_FROM = `units u JOIN towers t ON t.id = u.tower_id LEFT JOIN leads hl ON hl.id = u.hold_lead_id LEFT JOIN users hb ON hb.id = u.hold_by
  LEFT JOIN bookings b ON b.unit_id = u.id AND b.status = 'active'`;

export async function listProjects(user) {
  const { rows } = await query(
    `SELECT p.id, p.name, p.location, p.rera, p.notes, p.lat, p.lng, p.created_at AS "createdAt",
            (SELECT count(*)::int FROM towers t WHERE t.project_id = p.id) AS towers,
            (SELECT COALESCE(json_object_agg(s, n), '{}') FROM (SELECT ${EFFECTIVE} AS s, count(*)::int AS n FROM units u WHERE u.project_id = p.id GROUP BY 1) x) AS counts,
            (SELECT min(price)::float8 FROM units u WHERE u.project_id = p.id AND ${EFFECTIVE} = 'available' AND price > 0) AS "fromPrice"
       FROM projects p WHERE p.company_id = $1 ORDER BY lower(p.name)`, [user.companyId]);
  return rows;
}

export async function findProject(user, id) {
  if (!isId(id)) return null;
  const { rows: [p] } = await query('SELECT id, name, location, rera, notes, lat, lng FROM projects WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return p ?? null;
}

export async function projectInventory(user, id) {
  const p = await findProject(user, id);
  if (!p) return null;
  const [towers, units] = await Promise.all([
    query('SELECT id, name, position FROM towers WHERE project_id = $1 ORDER BY position, lower(name)', [p.id]),
    query(`SELECT ${UNIT_COLUMNS} FROM ${UNIT_FROM} WHERE u.project_id = $1 AND u.company_id = $2 ORDER BY u.floor DESC, length(u.number), u.number`, [p.id, user.companyId]),
  ]);
  return { project: p, towers: towers.rows, units: units.rows };
}

export async function findUnit(user, id, q = query) {
  if (!isId(id)) return null;
  const { rows: [u] } = await q(`SELECT ${UNIT_COLUMNS}, p.name AS "projectName" FROM ${UNIT_FROM} JOIN projects p ON p.id = u.project_id
    WHERE u.id = $1 AND u.company_id = $2`, [id, user.companyId]);
  return u ?? null;
}

export function readProject(body, { creating = false } = {}) {
  const v = {};
  if (creating || body.name !== undefined) { v.name = text(body.name, 120).replace(/\s+/g, ' '); if (!v.name) return { error: 'Give the project a name.' }; }
  for (const [k, max] of [['location', 200], ['rera', 60], ['notes', 2000]]) if (body[k] !== undefined) v[k] = text(String(body[k] ?? ''), max);
  if (body.place !== undefined) {
    const pin = parsePin(body.place);
    if (pin?.error) return { error: pin.error };
    v.lat = pin?.lat ?? null; v.lng = pin?.lng ?? null;
  }
  return { values: v };
}

const money = (v, what) => {
  if (v === undefined) return { skip: true };
  if (v === null || v === '') return { value: null };
  const n = parseMoney(v);
  return n === null ? { error: `Enter the ${what} in rupees, like 85 lakh or 8500000.` } : { value: n };
};

// Unit details an admin may change. Returns { values } or { error }.
export function readUnit(body) {
  const v = {};
  if (body.kind !== undefined) v.kind = text(String(body.kind ?? ''), 40);
  if (body.facing !== undefined) { v.facing = text(String(body.facing ?? ''), 20); if (v.facing && !FACINGS.includes(v.facing)) return { error: 'Choose a facing.' }; }
  if (body.note !== undefined) v.note = text(String(body.note ?? ''), 300);
  if (body.carpet !== undefined) {
    if (body.carpet === null || body.carpet === '') v.carpet = null;
    else { const n = Number(body.carpet); if (!(n > 0 && n < 1e6)) return { error: 'Enter the carpet area in sq ft.' }; v.carpet = r2(n); }
  }
  const p = money(body.price, 'price');
  if (p.error) return { error: p.error };
  if (!p.skip) v.price = p.value;
  if (body.status !== undefined) {
    if (!['available', 'sold', 'blocked'].includes(body.status)) return { error: 'A unit is booked from the booking form, and held for a lead from its Hold button.' };
    v.status = body.status;
  }
  return { values: v };
}

// Unit numbers for a new tower: "1201" style (floor then unit) or 1, 2, 3… (plots, villas).
export function towerUnits({ floors, perFloor, startFloor = 1, numbering = 'floor' }) {
  const out = [];
  let serial = 0;
  for (let f = startFloor; f < startFloor + floors; f++) {
    for (let n = 1; n <= perFloor; n++) {
      serial++;
      out.push({ floor: f, number: numbering === 'serial' ? String(serial) : f === 0 ? `G${String(n).padStart(2, '0')}` : `${f}${String(n).padStart(2, '0')}` });
    }
  }
  return out;
}

export async function holdUnit(user, unit, lead, hours) {
  if (!HOLD_HOURS.some(([h]) => h === hours)) return { error: 'Choose how long to hold it.' };
  if (unit.status !== 'available') return { error: unit.status === 'hold' ? `It’s already on hold for ${unit.holdLeadName ?? 'someone'}.` : 'Only available units can be held.' };
  const { rowCount } = await query(
    `UPDATE units u SET status = 'hold', hold_lead_id = $3, hold_by = $4, hold_until = now() + make_interval(hours => $5), updated_at = now()
      WHERE u.id = $1 AND u.company_id = $2 AND ${EFFECTIVE} = 'available'`, [unit.id, user.companyId, lead.id, user.id, hours]);
  return rowCount ? { ok: true } : { error: 'Someone else just changed this unit. Refresh and try again.' };
}

export const mayRelease = (user, unit) => isAdmin(user) || unit.holdBy === user.id || leadsOthers(user);

// ---------- channel partners ----------
export function readPartner(body, { creating = false } = {}) {
  const v = {};
  if (creating || body.name !== undefined) { v.name = text(body.name, 120); if (!v.name) return { error: 'Enter the partner’s name.' }; }
  for (const [k, max] of [['firm', 120], ['phone', 30], ['email', 160], ['rera', 60], ['notes', 1000]]) if (body[k] !== undefined) v[k] = text(String(body[k] ?? ''), max);
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: 'That email doesn’t look right.' };
  if (body.commissionPct !== undefined) { const n = Number(body.commissionPct); if (!(n >= 0 && n <= 20)) return { error: 'Commission is a % between 0 and 20.' }; v.commission_pct = r2(n); }
  if (body.active !== undefined) v.active = Boolean(body.active);
  return { values: v };
}

// All partners; with stats (leads, visits, bookings, sales and commission) for admins and managers.
export async function listPartners(user, { stats = false } = {}) {
  const { rows } = await query(
    `SELECT p.id, p.name, p.firm, p.phone, p.email, p.rera, p.notes, p.commission_pct::float8 AS "commissionPct", p.active
       ${stats ? `,
       (SELECT count(*)::int FROM leads l WHERE l.partner_id = p.id) AS leads,
       (SELECT count(*)::int FROM site_visits v JOIN leads l ON l.id = v.lead_id WHERE l.partner_id = p.id AND v.status = 'done') AS visits,
       (SELECT count(*)::int FROM bookings b WHERE b.partner_id = p.id AND b.status = 'active') AS bookings,
       (SELECT COALESCE(sum(b.total), 0)::float8 FROM bookings b WHERE b.partner_id = p.id AND b.status = 'active') AS sales,
       (SELECT COALESCE(sum(b.commission_amount), 0)::float8 FROM bookings b WHERE b.partner_id = p.id AND b.status = 'active') AS commission,
       (SELECT COALESCE(sum(b.commission_amount), 0)::float8 FROM bookings b WHERE b.partner_id = p.id AND b.status = 'active' AND b.commission_paid_at IS NOT NULL) AS paid` : ''}
       FROM partners p WHERE p.company_id = $1 ORDER BY p.active DESC, lower(p.name)`, [user.companyId]);
  return rows;
}

export async function findPartner(user, id) {
  if (!isId(id)) return null;
  const { rows: [p] } = await query('SELECT id, name, firm, commission_pct::float8 AS "commissionPct", active FROM partners WHERE id = $1 AND company_id = $2', [id, user.companyId]);
  return p ?? null;
}

export async function partnerBookings(user, partnerId) {
  const { rows } = await query(
    `SELECT b.id, b.number, to_char(b.booking_date, 'YYYY-MM-DD') AS "bookingDate", b.total::float8 AS total, b.commission_pct::float8 AS "commissionPct",
            b.commission_amount::float8 AS "commissionAmount", b.commission_paid_at AS "commissionPaidAt", b.deal_id AS "dealId",
            b.buyers -> 0 ->> 'name' AS "buyerName", b.unit ->> 'project' AS project, b.unit ->> 'name' AS "unitName"
       FROM bookings b WHERE b.company_id = $1 AND b.partner_id = $2 AND b.status = 'active' ORDER BY b.booking_date DESC`, [user.companyId, partnerId]);
  return rows;
}

// ---------- site visits ----------
export const VISIT_COLUMNS = `v.id, v.lead_id AS "leadId", l.name AS "leadName", l.phone AS "leadPhone", v.project_id AS "projectId", p.name AS "projectName",
  v.user_id AS "userId", h.name AS "userName", v.scheduled_at AS "scheduledAt", v.pickup, v.pickup_address AS "pickupAddress", v.status, v.outcome, v.notes,
  v.confirm_sent_at AS "confirmSentAt", v.reminder_sent_at AS "reminderSentAt", v.done_at AS "doneAt", v.created_at AS "createdAt",
  v.place_lat AS "placeLat", v.place_lng AS "placeLng", COALESCE(v.place_lat, p.lat) AS "pinLat", COALESCE(v.place_lng, p.lng) AS "pinLng",
  v.arrived_at AS "arrivedAt", v.arrive_lat AS "arriveLat", v.arrive_lng AS "arriveLng", v.arrive_accuracy AS "arriveAccuracy", v.arrive_distance AS "arriveDistance",
  v.left_at AS "leftAt", v.leave_lat AS "leaveLat", v.leave_lng AS "leaveLng", v.leave_distance AS "leaveDistance"`;
export const VISIT_FROM = `site_visits v JOIN leads l ON l.id = v.lead_id LEFT JOIN projects p ON p.id = v.project_id LEFT JOIN users h ON h.id = v.user_id`;
export const VISIT_VISIBLE = `v.company_id = $1 AND ($2 OR v.user_id = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))`;
export const visitArgs = user => [user.companyId, seesAll(user), visibleIds(user)];

export async function findVisit(user, id) {
  if (!isId(id)) return null;
  const { rows: [v] } = await query(`SELECT ${VISIT_COLUMNS} FROM ${VISIT_FROM} WHERE ${VISIT_VISIBLE} AND v.id = $4`, [...visitArgs(user), id]);
  return v ?? null;
}

export async function readVisit(user, body, { creating = false } = {}) {
  const v = {};
  if (creating || body.scheduledAt !== undefined) {
    const t = new Date(body.scheduledAt ?? '');
    if (Number.isNaN(t.getTime())) return { error: 'Choose the date and time of the visit.' };
    if (creating && t < Date.now() - 864e5) return { error: 'That time has already passed.' };
    if (t > Date.now() + 400 * 864e5) return { error: 'Choose a time within the next year.' };
    v.scheduled_at = t.toISOString();
  }
  if (body.projectId !== undefined) {
    if (body.projectId === null || body.projectId === '') v.project_id = null;
    else { const p = await findProject(user, body.projectId); if (!p) return { error: 'Choose a project.' }; v.project_id = p.id; v.projectName = p.name; }
  }
  if (body.pickup !== undefined) v.pickup = Boolean(body.pickup);
  if (body.pickupAddress !== undefined) v.pickup_address = text(String(body.pickupAddress ?? ''), 300);
  if (v.pickup && !v.pickup_address && creating) return { error: 'Add the pickup address, or turn pickup off.' };
  if (body.notes !== undefined) v.notes = text(String(body.notes ?? ''), 1000);
  // Where it happens on the map (optional; real estate falls back to the project's pin), for GPS check-in.
  if (body.place !== undefined) {
    const pin = parsePin(body.place);
    if (pin?.error) return { error: pin.error };
    v.place_lat = pin?.lat ?? null; v.place_lng = pin?.lng ?? null;
  }
  if (body.status !== undefined) { if (!VISIT_STATUS[body.status]) return { error: 'Choose what happened.' }; v.status = body.status; }
  if (body.outcome !== undefined) v.outcome = text(String(body.outcome ?? ''), 80) || null;
  return { values: v };
}

// Booking a visit moves a lead that is still new / in progress / call later / no answer to the "site visit booked" stage.
export async function moveToMeeting(user, leadId) {
  const { stages } = setupOf(user);
  const meeting = firstOfType(stages, 'meeting');
  if (!meeting) return null;
  const { rows: [l] } = await query('SELECT status FROM leads WHERE id = $1 AND company_id = $2', [leadId, user.companyId]);
  if (!l || !['new', 'positive', 'later', 'noanswer'].includes(typeOf(stages, l.status))) return null;
  await query('UPDATE leads SET status = $3, updated_at = now() WHERE id = $1 AND company_id = $2', [leadId, user.companyId, meeting]);
  fireAutomations(user.companyId, 'stage_changed', { leadId, data: { to: meeting } });
  return meeting;
}

const visitTime = (iso, zone, short = false) => new Date(iso).toLocaleString('en-IN', short
  ? { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }
  : { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone });

export const DEFAULT_VISIT_TEXT = {
  confirm: 'Hi {first_name}, your site visit to {visit_project} is confirmed for {visit_time}.{visit_pickup} {agent} ({agent_phone}) will meet you there. – {company}',
  reminder: 'Hi {first_name}, a reminder of your site visit to {visit_project} on {visit_time}.{visit_pickup} See you soon! – {agent}, {company}',
};
// The standard confirmation and reminder for this business: "your appointment", "your demo", "your test drive"…
export function visitTexts(setup) {
  if (setup.terms.places) return DEFAULT_VISIT_TEXT;
  const m = setup.terms.meeting;
  return {
    confirm: `Hi {first_name}, your ${m} is confirmed for {visit_time}. {agent} ({agent_phone}) is your contact for any questions. – {company}`,
    reminder: `Hi {first_name}, a reminder of your ${m} on {visit_time}. See you soon! – {agent}, {company}`,
  };
}

// The lead with the visit's details added, so templates can use {visit_time}, {visit_project}, {visit_pickup}.
async function visitLead(companyId, visit, zone) {
  const lead = await leadForSending(companyId, visit.leadId);
  if (!lead) return null;
  if (visit.userName) { lead.agentName = visit.userName; }
  lead.details = { ...(lead.details ?? {}), visit_time: visitTime(visit.scheduledAt, zone), visit_time_short: visitTime(visit.scheduledAt, zone, true),
    visit_project: visit.projectName ?? 'our project', visit_pickup: visit.pickup ? ` Our car will pick you up from ${visit.pickupAddress}.` : '' };
  return lead;
}

export async function realtySettings(companyId) {
  const { rows: [c] } = await query('SELECT realty, time_zone AS zone FROM companies WHERE id = $1', [companyId]);
  const s = c?.realty ?? {};
  return { reminderHours: Number.isInteger(s.reminderHours) ? s.reminderHours : 3, confirmTemplateId: s.confirmTemplateId ?? null, reminderTemplateId: s.reminderTemplateId ?? null, zone: c?.zone || 'Asia/Kolkata' };
}

// Sends the confirmation or reminder to the buyer. WhatsApp goes out by itself only when WhatsApp Business is connected
// and the chosen template is Meta-approved; otherwise it opens in the person's own WhatsApp (returns a link).
export async function notifyVisit(user, visit, kind, channel) {
  const settings = await realtySettings(user.companyId);
  const setup = setupOf(user);
  const lead = await visitLead(user.companyId, visit, settings.zone);
  if (!lead) return { ok: false, error: 'Lead not found.' };
  const template = await findTemplate(user.companyId, kind === 'confirm' ? settings.confirmTemplateId : settings.reminderTemplateId);
  const usable = template && template.channel === channel ? template : null;
  let manual = false;
  if (channel === 'whatsapp') {
    const ch = await loadChannel(user.companyId, 'whatsapp');
    manual = !(isConnected('whatsapp', ch) && usable?.waName);
  }
  const r = await sendToLead(user.companyId, lead, {
    channel, template: usable, body: usable ? undefined : visitTexts(setup)[kind], subject: usable?.subject ?? `Your ${setup.terms.meeting}: ${lead.details.visit_time}`,
    userId: user.id, manual, agentName: visit.userName ?? user.name, agentPhone: lead.agentPhone ?? user.phone,
    confirmed: true, // about a visit they booked
  });
  if (r.ok) await query(`UPDATE site_visits SET ${kind === 'confirm' ? 'confirm_sent_at' : 'reminder_sent_at'} = now() WHERE id = $1`, [visit.id]);
  return r;
}

// ---------- scheduler: holds that ran out, and visit reminders ----------
export async function processRealty() {
  let done = 0;
  // Holds that ran out: free the unit and tell whoever held it.
  const { rows: freed } = await query(
    `UPDATE units u SET status = 'available', hold_lead_id = NULL, hold_by = NULL, hold_until = NULL, updated_at = now()
       FROM units o LEFT JOIN towers t ON t.id = o.tower_id LEFT JOIN leads l ON l.id = o.hold_lead_id
      WHERE u.id = o.id AND u.status = 'hold' AND (u.hold_until < now() OR u.hold_lead_id IS NULL)
      RETURNING u.company_id AS "companyId", o.hold_by AS "holdBy", o.hold_lead_id AS "leadId", t.name AS tower, u.number, l.name AS "leadName"`);
  for (const f of freed) {
    if (!f.holdBy) continue;
    await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
      [f.companyId, f.holdBy, f.leadId, `The hold on ${[f.tower, f.number].filter(Boolean).join('-')}${f.leadName ? ` for ${f.leadName}` : ''} has ended. The unit is available again.`]);
    done++;
  }
  // Visit reminders, the chosen number of hours before: to the person hosting it, and to the buyer when that can go out by itself.
  const { rows: due } = await query(
    `SELECT v.id, v.company_id AS "companyId", v.lead_id AS "leadId", l.name AS "leadName", l.email AS "leadEmail", v.user_id AS "userId", h.name AS "userName",
            p.name AS "projectName", v.scheduled_at AS "scheduledAt", v.pickup, v.pickup_address AS "pickupAddress", c.realty, c.time_zone AS zone,
            c.industry, c.stages, c.fields
       FROM site_visits v JOIN leads l ON l.id = v.lead_id JOIN companies c ON c.id = v.company_id
       LEFT JOIN users h ON h.id = v.user_id LEFT JOIN projects p ON p.id = v.project_id
      WHERE c.blocked_at IS NULL AND v.status = 'scheduled' AND v.reminder_sent_at IS NULL AND v.scheduled_at > now()
        AND v.scheduled_at <= now() + make_interval(hours => COALESCE((c.realty ->> 'reminderHours')::int, 3))
        AND COALESCE((c.realty ->> 'reminderHours')::int, 3) > 0
      LIMIT 100`);
  for (const v of due) {
    const { rowCount } = await query('UPDATE site_visits SET reminder_sent_at = now() WHERE id = $1 AND reminder_sent_at IS NULL', [v.id]);
    if (!rowCount) continue;
    const zone = v.zone || 'Asia/Kolkata';
    const setup = setupOf(v);
    if (v.userId) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
      [v.companyId, v.userId, v.leadId, `${setup.terms.Meeting} at ${visitTime(v.scheduledAt, zone, true)}: ${v.leadName}${v.projectName ? `, ${v.projectName}` : ''}${v.pickup ? ` (pickup from ${v.pickupAddress})` : ''}.`]);
    try {
      const lead = await visitLead(v.companyId, v, zone);
      const template = await findTemplate(v.companyId, v.realty?.reminderTemplateId);
      const wa = await loadChannel(v.companyId, 'whatsapp');
      if (template?.channel === 'whatsapp' && template.waName && isConnected('whatsapp', wa)) await sendToLead(v.companyId, lead, { channel: 'whatsapp', template, agentName: v.userName });
      else if (lead?.email) await sendToLead(v.companyId, lead, { channel: 'email', template: template?.channel === 'email' ? template : null, body: template?.channel === 'email' ? undefined : visitTexts(setup).reminder, subject: `Your ${setup.terms.meeting}: ${lead.details.visit_time}`, agentName: v.userName });
    } catch (e) { console.error('visit reminder', e); }
    done++;
  }
  return done;
}

// ---------- bookings ----------
export const BOOKING_COLUMNS = `b.id, b.number, b.deal_id AS "dealId", b.unit_id AS "unitId", b.lead_id AS "leadId", b.project_id AS "projectId", b.partner_id AS "partnerId",
  pt.name AS "partnerName", pt.firm AS "partnerFirm", to_char(b.booking_date, 'YYYY-MM-DD') AS "bookingDate", b.buyers, b.unit, b.price, b.total::float8 AS total,
  b.commission_pct::float8 AS "commissionPct", b.commission_amount::float8 AS "commissionAmount", b.commission_paid_at AS "commissionPaidAt", b.notes, b.status,
  b.cancelled_at AS "cancelledAt", b.cancel_reason AS "cancelReason", u.name AS "createdByName", b.created_at AS "createdAt"`;
const BOOKING_FROM = `bookings b JOIN deals d ON d.id = b.deal_id LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN partners pt ON pt.id = b.partner_id LEFT JOIN users u ON u.id = b.created_by`;
const BOOKING_VISIBLE = `b.company_id = $1 AND ($2 OR d.owner_id = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))`;

export async function findBooking(user, id) {
  if (!isId(id)) return null;
  const { rows: [b] } = await query(`SELECT ${BOOKING_COLUMNS} FROM ${BOOKING_FROM} WHERE ${BOOKING_VISIBLE} AND b.id = $4`, [user.companyId, seesAll(user), visibleIds(user), id]);
  return b ?? null;
}

export async function bookingsFor(user, { leadId = null, dealId = null }) {
  const { rows } = await query(`SELECT ${BOOKING_COLUMNS} FROM ${BOOKING_FROM} WHERE ${BOOKING_VISIBLE} AND ($4::uuid IS NULL OR b.lead_id = $4) AND ($5::uuid IS NULL OR b.deal_id = $5)
    ORDER BY b.status, b.booking_date DESC`, [user.companyId, seesAll(user), visibleIds(user), leadId, dealId]);
  return rows;
}

const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
// Checks the booking form. Returns { values } or { error }.
export function readBooking(body) {
  const buyers = (Array.isArray(body.buyers) ? body.buyers : []).slice(0, 4).map(b => ({
    name: text(String(b?.name ?? ''), 120), relation: text(String(b?.relation ?? ''), 40), phone: text(String(b?.phone ?? ''), 30), email: text(String(b?.email ?? ''), 160),
    pan: text(String(b?.pan ?? ''), 10).toUpperCase(), address: text(String(b?.address ?? ''), 400),
  })).filter(b => b.name);
  if (!buyers.length) return { error: 'Enter the buyer’s name.' };
  const badPan = buyers.find(b => b.pan && !PAN.test(b.pan));
  if (badPan) return { error: `${badPan.name}’s PAN doesn’t look right. It looks like ABCDE1234F.` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.bookingDate ?? '') || Number.isNaN(Date.parse(body.bookingDate))) return { error: 'Choose the booking date.' };
  const p = body.price ?? {};
  const price = {};
  for (const k of ['basic', 'plc', 'parking', 'club', 'other', 'registration']) {
    const n = parseMoney(p[k] ?? 0);
    if (n === null) return { error: 'Enter prices in rupees, like 85 lakh or 8500000.' };
    price[k] = n;
  }
  if (!(price.basic > 0)) return { error: 'Enter the basic price.' };
  price.otherLabel = text(String(p.otherLabel ?? ''), 60);
  for (const [k, max] of [['gstPct', 28], ['stampPct', 15]]) { const n = Number(p[k] ?? 0); if (!(n >= 0 && n <= max)) return { error: k === 'gstPct' ? 'GST is a % from 0 to 28.' : 'Stamp duty is a % from 0 to 15.' }; price[k] = n; }
  const totals = bookingTotals(price);
  const plan = (Array.isArray(body.plan) ? body.plan : []).slice(0, 40).map(r => ({ name: text(String(r?.name ?? ''), 80), dueDate: r?.dueDate, amount: parseMoney(r?.amount ?? 0) }));
  for (const r of plan) {
    if (!r.name) return { error: 'Every payment in the plan needs a name.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dueDate ?? '')) return { error: `Choose a due date for “${r.name}”.` };
    if (!(r.amount > 0)) return { error: `Enter the amount for “${r.name}”.` };
  }
  const planned = r2(plan.reduce((a, r) => a + r.amount, 0));
  if (plan.length && Math.abs(planned - totals.total) > 1) return { error: `The payment plan adds up to ₹${planned.toLocaleString('en-IN')}, but the total is ₹${totals.total.toLocaleString('en-IN')}. Make them match.` };
  const token = parseMoney(body.tokenAmount ?? 0);
  if (token === null || token > totals.total) return { error: 'The booking amount received can’t be more than the total.' };
  const tokenMode = token > 0 ? (PAYMENT_MODES.includes(body.tokenMode) ? body.tokenMode : null) : '';
  if (tokenMode === null) return { error: 'Choose how the booking amount was paid.' };
  const commissionPct = Number(body.commissionPct ?? 0);
  if (!(commissionPct >= 0 && commissionPct <= 20)) return { error: 'Commission is a % between 0 and 20.' };
  return { values: { buyers, bookingDate: body.bookingDate, price, totals, plan, token, tokenMode, tokenRef: text(String(body.tokenRef ?? ''), 80),
    commissionPct, notes: text(String(body.notes ?? ''), 2000) } };
}

// Books a unit: makes (or wins) the deal, numbers the booking, marks the unit booked, adds the payment plan
// as the deal's instalments, and records the booking amount with a receipt. Returns { booking } or { error, status }.
// `lead` is a lead the user can see; `deal` (optional) one they may edit.
export async function createBooking(user, { unit, lead, deal, partner, values: v }) {
  if (!(unit.status === 'available' || (unit.status === 'hold' && unit.holdLeadId === lead.id))) {
    return { error: unit.status === 'hold' ? `This unit is on hold for ${unit.holdLeadName ?? 'another buyer'}.` : 'This unit is not available.', status: 409 };
  }
  const t = v.totals;
  const commission = partner ? Math.round(t.agreement * v.commissionPct / 100) : 0;
  const snapshot = { project: unit.projectName, tower: unit.towerName, name: unitName(unit), number: unit.number, floor: unit.floor, kind: unit.kind, carpet: unit.carpet, facing: unit.facing };
  const title = `${unit.projectName} ${unitName(unit)} · ${v.buyers[0].name}`;
  const { stages } = setupOf(user);
  let leadMoved = null;
  const result = await transaction(async q => {
    // Lock the unit, then check again: two people can't book the same flat.
    const { rows: [now] } = await q(`SELECT ${EFFECTIVE} AS status, u.hold_lead_id AS "holdLeadId" FROM units u WHERE u.id = $1 AND u.company_id = $2 FOR UPDATE`, [unit.id, user.companyId]);
    if (!now || !(now.status === 'available' || (now.status === 'hold' && now.holdLeadId === lead.id))) return { error: 'Someone else just booked or held this unit.', status: 409 };
    let dealId = deal?.id;
    if (dealId) {
      await q(`UPDATE deals SET value = $3, status = 'won', lost_reason = NULL, lost_note = NULL, closed_at = COALESCE(CASE WHEN status = 'won' THEN closed_at END, now()), updated_at = now()
                WHERE id = $1 AND company_id = $2`, [dealId, user.companyId, t.total]);
    } else {
      const { rows: [d] } = await q(
        `INSERT INTO deals (company_id, title, value, stage, lead_id, account_id, owner_id, status, closed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'won', now()) RETURNING id`,
        [user.companyId, title.slice(0, 140), t.total, dealSetupOf(user).stages.at(-1).name, lead.id, lead.accountId ?? null, lead.assignedTo ?? user.id]);
      dealId = d.id;
    }
    const number = await nextNumber(q, user.companyId, 'booking', 'BK', v.bookingDate);
    const { rows: [b] } = await q(
      `INSERT INTO bookings (company_id, number, deal_id, unit_id, lead_id, project_id, partner_id, booking_date, buyers, unit, price, total, commission_pct, commission_amount, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id`,
      [user.companyId, number, dealId, unit.id, lead.id, unit.projectId, partner?.id ?? null, v.bookingDate, JSON.stringify(v.buyers), JSON.stringify(snapshot),
        JSON.stringify(v.price), t.total, partner ? v.commissionPct : 0, commission, v.notes, user.id]);
    await q(`UPDATE units SET status = 'booked', hold_lead_id = NULL, hold_by = NULL, hold_until = NULL, updated_at = now() WHERE id = $1`, [unit.id]);
    const firstId = [];
    for (const r of v.plan) {
      const { rows: [i] } = await q('INSERT INTO instalments (company_id, deal_id, name, due_date, amount) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [user.companyId, dealId, r.name, r.dueDate, r.amount]);
      firstId.push(i.id);
    }
    // The lead is now a buyer: won stage, out of the call queue; its project and partner are filled in if empty.
    const won = firstOfType(stages, 'won');
    const { rows: [l] } = await q('SELECT status FROM leads WHERE id = $1', [lead.id]);
    if (won && l && !CLOSED_TYPES.includes(typeOf(stages, l.status))) { await q('UPDATE leads SET status = $2, next_call_at = NULL, updated_at = now() WHERE id = $1', [lead.id, won]); leadMoved = won; }
    await q('UPDATE leads SET project_id = COALESCE(project_id, $2), partner_id = COALESCE(partner_id, $3) WHERE id = $1', [lead.id, unit.projectId, partner?.id ?? null]);
    return { id: b.id, dealId, number, firstInstalment: firstId[0] ?? null };
  });
  if (result.error) return result;
  if (v.token > 0 && v.tokenMode) {
    await recordPayment(user, { id: result.dealId }, { amount: v.token, paidOn: v.bookingDate, mode: v.tokenMode, reference: v.tokenRef, note: `Booking amount, ${result.number}` },
      { instalmentId: result.firstInstalment });
  }
  fireAutomations(user.companyId, 'deal_won', { leadId: lead.id, data: { dealId: result.dealId } });
  if (leadMoved) fireAutomations(user.companyId, 'stage_changed', { leadId: lead.id, data: { to: leadMoved } });
  fireWebhooks(user.companyId, 'deal.won', { id: result.dealId, title, value: t.total, lead: { id: lead.id, name: lead.name, phone: lead.phone }, booking: result.number, unit: snapshot.name, project: snapshot.project, by: user.name });
  return { booking: await findBooking(user, result.id) };
}

// ---------- project-wise and partner-wise report ----------
// For the period: new leads (by when they were added), visits (by visit day), bookings and ₹ (by booking day).
// `person`: null for everyone the user may see, or a list of user ids. Inventory counts are for today and not per person.
export async function projectReport(user, { from, to, person }) {
  const zone = user.timeZone || 'Asia/Kolkata', c = user.companyId;
  const inRange = col => `(${col} AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date`;
  const args = [c, from, to, zone, person];
  const [projects, partners] = await Promise.all([
    query(
      `SELECT p.id, p.name,
              (SELECT count(*)::int FROM leads l WHERE l.project_id = p.id AND ${inRange('l.created_at')} AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[]))) AS leads,
              (SELECT count(*)::int FROM site_visits v JOIN leads l ON l.id = v.lead_id WHERE v.project_id = p.id AND v.status <> 'cancelled' AND ${inRange('v.scheduled_at')}
                  AND ($5::uuid[] IS NULL OR v.user_id = ANY($5::uuid[]) OR l.assigned_to = ANY($5::uuid[]))) AS visits,
              (SELECT count(*)::int FROM site_visits v JOIN leads l ON l.id = v.lead_id WHERE v.project_id = p.id AND v.status = 'done' AND ${inRange('v.scheduled_at')}
                  AND ($5::uuid[] IS NULL OR v.user_id = ANY($5::uuid[]) OR l.assigned_to = ANY($5::uuid[]))) AS "visitsDone",
              (SELECT count(*)::int FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.project_id = p.id AND b.status = 'active' AND b.booking_date BETWEEN $2::date AND $3::date
                  AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[]))) AS bookings,
              (SELECT COALESCE(sum(b.total), 0)::float8 FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.project_id = p.id AND b.status = 'active' AND b.booking_date BETWEEN $2::date AND $3::date
                  AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[]))) AS value,
              (SELECT COALESCE(json_object_agg(s, n), '{}') FROM (SELECT ${EFFECTIVE} AS s, count(*)::int AS n FROM units u WHERE u.project_id = p.id GROUP BY 1) x) AS units
         FROM projects p WHERE p.company_id = $1 ORDER BY lower(p.name)`, args),
    query(
      `SELECT pt.id, pt.name, pt.firm,
              (SELECT count(*)::int FROM leads l WHERE l.partner_id = pt.id AND ${inRange('l.created_at')} AND ($5::uuid[] IS NULL OR l.assigned_to = ANY($5::uuid[]))) AS leads,
              (SELECT count(*)::int FROM site_visits v JOIN leads l ON l.id = v.lead_id WHERE l.partner_id = pt.id AND v.status = 'done' AND ${inRange('v.scheduled_at')}
                  AND ($5::uuid[] IS NULL OR v.user_id = ANY($5::uuid[]) OR l.assigned_to = ANY($5::uuid[]))) AS "visitsDone",
              (SELECT count(*)::int FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.partner_id = pt.id AND b.status = 'active' AND b.booking_date BETWEEN $2::date AND $3::date
                  AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[]))) AS bookings,
              (SELECT COALESCE(sum(b.total), 0)::float8 FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.partner_id = pt.id AND b.status = 'active' AND b.booking_date BETWEEN $2::date AND $3::date
                  AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[]))) AS value,
              (SELECT COALESCE(sum(b.commission_amount), 0)::float8 FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.partner_id = pt.id AND b.status = 'active' AND b.booking_date BETWEEN $2::date AND $3::date
                  AND ($5::uuid[] IS NULL OR d.owner_id = ANY($5::uuid[]))) AS commission
         FROM partners pt WHERE pt.company_id = $1 ORDER BY lower(pt.name)`, args),
  ]);
  const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);
  const p = projects.rows;
  return {
    summary: { leads: sum(p, 'leads'), visits: sum(p, 'visits'), visitsDone: sum(p, 'visitsDone'), bookings: sum(p, 'bookings'), value: sum(p, 'value'),
      available: p.reduce((a, r) => a + (r.units.available ?? 0), 0) },
    projects: p,
    partners: partners.rows.filter(r => r.leads || r.visitsDone || r.bookings),
  };
}
