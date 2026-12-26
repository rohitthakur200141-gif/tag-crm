import { leave } from '@/lib/admin-door';
import { endSession } from '@/lib/auth';
import { clearGoogle, googlePerson } from '@/lib/google';
import { route, json } from '@/lib/api';

export const POST = route(async () => {
  await endSession();
  await leave(); // the admin panel, if it is open in this browser
  await clearGoogle(await googlePerson()); // a half-finished Google sign-in goes too
  return json({ ok: true });
}, { auth: 'none' });
