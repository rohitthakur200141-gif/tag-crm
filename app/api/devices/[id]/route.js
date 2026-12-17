import { route, json, fail } from '@/lib/api';
import { isId } from '@/lib/sales';
import { audit } from '@/lib/audit';
import { removeDevice } from '@/lib/devices';

// DELETE: remove your other phone or computer (lost or old). It's signed out and needs an emailed code to come back.
export const DELETE = route(async ({ user, params }) => {
  if (!isId(params.id) || params.id === user.deviceId) return fail('Device not found. To leave this device, use Sign out.', 404);
  const removed = await removeDevice(user.id, params.id);
  if (!removed) return fail('Device not found.', 404);
  audit(user, 'auth.device_removed', `${removed.label} (${removed.kind})`);
  return json({ ok: true });
}, { anyPlan: true });
