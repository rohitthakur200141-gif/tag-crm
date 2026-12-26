import { route, json } from '@/lib/api';
import { usage } from '@/lib/admin-stats';

// GET: what customers use, on which devices, in which languages and at what hours.
export const GET = route(async () => json(await usage()), { auth: 'platform' });
