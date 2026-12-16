import { endSession } from '@/lib/auth';
import { route, json } from '@/lib/api';

export const POST = route(async () => {
  await endSession();
  return json({ ok: true });
}, { auth: 'none' });
