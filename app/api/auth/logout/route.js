import { endSession } from '@/lib/auth';
import { clearGoogle, googlePerson } from '@/lib/google';
import { route, json } from '@/lib/api';

export const POST = route(async () => {
  await endSession();
  await clearGoogle(await googlePerson()); // a half-finished Google sign-in goes too
  return json({ ok: true });
}, { auth: 'none' });
