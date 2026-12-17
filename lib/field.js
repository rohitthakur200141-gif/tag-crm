import 'server-only';
import { query } from './db';
import { seesAll, visibleIds } from './auth';
import { EARLY_HOURS, LATE_HOURS, MAX_ACCURACY, distanceM, distanceText, fieldOf } from './field-kinds';

// GPS check-in for visits and meetings. The browser asks for the position only when the person taps
// "I've arrived" or "Leaving" on a visit they host; nothing is tracked in the background.

export async function fieldSettings(companyId) {
  const { rows: [c] } = await query('SELECT field FROM companies WHERE id = $1', [companyId]);
  return fieldOf(c?.field);
}

// Reads { lat, lng, accuracy } sent by the browser. Returns { pos } or { error }.
export function readPosition(body) {
  const lat = Number(body?.lat), lng = Number(body?.lng), accuracy = Number(body?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: 'We couldn’t read your location. Try again.' };
  if (!Number.isFinite(accuracy) || accuracy < 0) return { error: 'We couldn’t read how accurate your location is. Try again.' };
  if (accuracy > MAX_ACCURACY) return { error: `Your location is only accurate to about ${distanceText(accuracy)}. Turn on Location (GPS), step outside if you can, and try again.` };
  return { pos: { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, accuracy: Math.round(accuracy) } };
}

// step: 'arrive' | 'leave'. visit comes from findVisit (with pinLat/pinLng, arrivedAt, leftAt).
// Returns { ok, distance, far } or { error, status }.
export async function checkIn(user, visit, step, pos) {
  const field = await fieldSettings(user.companyId);
  if (!field.on) return { error: 'GPS check-in is switched off. An admin can switch it on in Settings.', status: 403 };
  if (visit.userId && visit.userId !== user.id) return { error: `Only ${visit.userName ?? 'the person taking it'} can check in to this one.`, status: 403 };
  if (visit.status === 'cancelled') return { error: 'This was cancelled.', status: 409 };
  const at = new Date(visit.scheduledAt).getTime(), now = Date.now();
  const pin = visit.pinLat != null && visit.pinLng != null ? { lat: visit.pinLat, lng: visit.pinLng } : null;
  const distance = pin ? distanceM(pin, pos) : null;
  const far = distance != null && distance > field.radius;
  if (step === 'arrive') {
    if (visit.arrivedAt) return { error: 'You already checked in here.', status: 409 };
    if (now < at - EARLY_HOURS * 36e5) return { error: `Check in when you get there: this is booked for ${new Date(at).toLocaleString('en-IN', { timeZone: user.timeZone || 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`, status: 409 };
    if (now > at + LATE_HOURS * 36e5) return { error: `Check-in closes ${LATE_HOURS} hours after the booked time.`, status: 409 };
    const { rowCount } = await query(
      `UPDATE site_visits SET arrived_at = now(), arrived_by = $3, arrive_lat = $4, arrive_lng = $5, arrive_accuracy = $6, arrive_distance = $7,
              user_id = COALESCE(user_id, $3), updated_at = now()
        WHERE id = $1 AND company_id = $2 AND arrived_at IS NULL`,
      [visit.id, user.companyId, user.id, pos.lat, pos.lng, pos.accuracy, distance]);
    if (!rowCount) return { error: 'You already checked in here.', status: 409 };
  } else {
    if (!visit.arrivedAt) return { error: 'Tap “I’ve arrived” first.', status: 409 };
    if (visit.leftAt) return { error: 'You already checked out.', status: 409 };
    const { rowCount } = await query(
      `UPDATE site_visits SET left_at = now(), leave_lat = $3, leave_lng = $4, leave_accuracy = $5, leave_distance = $6, updated_at = now()
        WHERE id = $1 AND company_id = $2 AND arrived_at IS NOT NULL AND left_at IS NULL`,
      [visit.id, user.companyId, pos.lat, pos.lng, pos.accuracy, distance]);
    if (!rowCount) return { error: 'You already checked out.', status: 409 };
  }
  return { ok: true, distance, far, radius: field.radius };
}

// For managers: today's visits with their check-ins, and each person's check-in rate over `days` days.
// Visits count once their booked time has passed and they weren't cancelled.
export async function fieldOverview(user, { days = 30, zone = 'Asia/Kolkata' } = {}) {
  const field = await fieldSettings(user.companyId);
  const args = [user.companyId, seesAll(user), visibleIds(user)];
  const { rows: people } = await query(
    `SELECT h.id, h.name,
            count(*)::int AS visits,
            count(*) FILTER (WHERE v.arrived_at IS NOT NULL)::int AS "checkedIn",
            count(*) FILTER (WHERE v.arrive_distance > $5)::int AS far,
            round(avg(EXTRACT(EPOCH FROM (v.left_at - v.arrived_at)) / 60) FILTER (WHERE v.left_at IS NOT NULL))::int AS "avgMinutes"
       FROM site_visits v JOIN users h ON h.id = v.user_id
      WHERE v.company_id = $1 AND ($2 OR v.user_id = ANY($3::uuid[]))
        AND v.status <> 'cancelled' AND v.scheduled_at < now() AND v.scheduled_at > now() - make_interval(days => $4)
      GROUP BY h.id, h.name ORDER BY count(*) DESC`, [...args, days, field.radius]);
  const { rows: today } = await query(
    `SELECT v.id, v.lead_id AS "leadId", l.name AS "leadName", h.name AS "userName", v.user_id AS "userId", p.name AS "projectName",
            v.scheduled_at AS "scheduledAt", v.status, v.arrived_at AS "arrivedAt", v.left_at AS "leftAt", v.arrive_distance AS "arriveDistance",
            v.arrive_lat AS "arriveLat", v.arrive_lng AS "arriveLng", (COALESCE(v.place_lat, p.lat) IS NOT NULL) AS "hasPin"
       FROM site_visits v JOIN leads l ON l.id = v.lead_id LEFT JOIN users h ON h.id = v.user_id LEFT JOIN projects p ON p.id = v.project_id
      WHERE v.company_id = $1 AND ($2 OR v.user_id = ANY($3::uuid[]) OR l.assigned_to = ANY($3::uuid[]))
        AND v.status <> 'cancelled'
        AND (v.scheduled_at AT TIME ZONE $4)::date = (now() AT TIME ZONE $4)::date
      ORDER BY v.scheduled_at`, [...args, zone]);
  return {
    field, days,
    people: people.map(p => ({ ...p, rate: p.visits ? Math.round((p.checkedIn / p.visits) * 100) : 0 })),
    today: today.map(v => ({ ...v, far: v.arriveDistance != null && v.arriveDistance > field.radius })),
  };
}
