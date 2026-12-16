import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { route, json, fail, readBody, text } from '@/lib/api';
import { findBooking } from '@/lib/realty';
import { audit } from '@/lib/audit';

export const GET = route(async ({ user, params }) => {
  const b = await findBooking(user, params.id);
  return b ? json({ booking: b }) : fail('Booking not found.', 404);
}, { anyPlan: true });

// PATCH { commissionPaid: true | false } or { cancel: true, reason } (admins). Cancelling frees the unit;
// the deal, its payments and instalments stay, so refunds can be recorded.
export const PATCH = route(async ({ request, user, params }) => {
  if (!isAdmin(user)) return fail('Only admins can change a booking.', 403);
  const b = await findBooking(user, params.id);
  if (!b) return fail('Booking not found.', 404);
  const body = await readBody(request) ?? {};
  if (body.commissionPaid !== undefined) {
    if (!b.partnerId) return fail('This booking has no channel partner.');
    await query('UPDATE bookings SET commission_paid_at = $2 WHERE id = $1', [b.id, body.commissionPaid ? new Date().toISOString() : null]);
  }
  if (body.cancel) {
    if (b.status === 'cancelled') return fail('It’s already cancelled.');
    const reason = text(String(body.reason ?? ''), 300);
    if (!reason) return fail('Say why it was cancelled.');
    await query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancel_reason = $2 WHERE id = $1`, [b.id, reason]);
    if (b.unitId) await query(`UPDATE units SET status = 'available', updated_at = now() WHERE id = $1 AND status IN ('booked', 'sold')`, [b.unitId]);
    audit(user, 'booking.cancel', `${b.number}: ${b.unit.project} ${b.unit.name}. ${reason}`, b.id);
  }
  return json({ booking: await findBooking(user, b.id) });
}, { requires: 'active' });
