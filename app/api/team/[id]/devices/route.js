import { route, json, fail } from '@/lib/api';
import { isId } from '@/lib/sales';
import { audit } from '@/lib/audit';
import { member } from '@/lib/team';
import { devicesOf, removeDevice } from '@/lib/devices';

// GET: a teammate's phone and computer. DELETE ?device=<id>: remove one (for a lost phone, or a password
// that was shared). Owners and admins only; admins can't remove the owner's devices.
export const GET = route(async ({ user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  return json(await devicesOf(m.id, m.id === user.id ? user.deviceId : null));
}, { auth: 'admin' });

export const DELETE = route(async ({ request, user, params }) => {
  const m = await member(user, params.id);
  if (!m) return fail('Teammate not found.', 404);
  if (m.role === 'owner' && user.role !== 'owner') return fail('Only the owner can remove the owner’s devices.', 403);
  const deviceId = new URL(request.url).searchParams.get('device');
  if (!isId(deviceId) || deviceId === user.deviceId) return fail('Device not found.', 404);
  const removed = await removeDevice(m.id, deviceId);
  if (!removed) return fail('Device not found.', 404);
  audit(user, 'auth.device_removed', `${m.name}: ${removed.label} (${removed.kind})`, m.id);
  return json({ ok: true });
}, { auth: 'admin' });
