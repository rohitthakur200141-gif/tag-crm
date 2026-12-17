import { route, json, fail, readBody } from '@/lib/api';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { confirmDevice, resendCode } from '@/lib/devices';

// POST { ticket, code }: the emailed code for signing in on a new phone or computer (lib/devices.js).
// POST { ticket, resend: true }: email a fresh code.
export const POST = route(async ({ request }) => {
  if (limited('device-ip:' + clientIp(request), 30, 15)) return fail('Too many attempts. Try again in 15 minutes.', 429);
  const body = await readBody(request);
  const result = body?.resend ? await resendCode(body?.ticket) : await confirmDevice(body?.ticket, body?.code, request);
  return result.error ? fail(result.error, result.status) : json(result);
}, { auth: 'none' });
