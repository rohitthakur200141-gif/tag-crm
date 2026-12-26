import { route, json, fail, readBody } from '@/lib/api';
import { adminLog } from '@/lib/admin';
import { enterCode, enterPassword, leave, sendAgain } from '@/lib/admin-door';
import { clientIp } from '@/lib/client-ip';
import { deviceLabel } from '@/lib/devices';
import { mainEmails } from '@/lib/platform';
import { limited } from '@/lib/tokens';

// The door of the admin panel (lib/admin-door.js).
// POST { password }: the right one sends the OTP. With fresh: true it is a new password, saved once the OTP is right.
// POST { code }: the OTP opens the panel. { resend: true }: a new OTP. { leave: true }: closes the panel in this browser.
export const POST = route(async ({ request }) => {
  const b = (await readBody(request)) ?? {}, ip = clientIp(request);
  if (!mainEmails().length) return fail('Not found.', 404);
  if (b.leave) { await leave(); return json({ ok: true }); }
  if (limited('door:' + ip, 20, 15)) return fail('Too many tries. Please wait 15 minutes.', 429);
  const r = b.resend ? await sendAgain() : b.code !== undefined ? await enterCode(b.code) : await enterPassword(b.password, b.fresh === true, ip);
  if (r.error) return fail(r.error, r.status);
  if (!r.admin) return json(r);
  if (r.chosen) await adminLog(r.admin, 'panel.password', 'It counts from now on. The panel was closed on every other device.');
  await adminLog(r.admin, 'panel.open', deviceLabel(request.headers.get('user-agent')));
  return json({ ok: true });
}, { auth: 'none' });
