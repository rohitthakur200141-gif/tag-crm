import { route, json } from '@/lib/api';
import { devicesOf } from '@/lib/devices';

// GET: your phone and computer, and how many times you can still change each this month.
export const GET = route(async ({ user }) => json(await devicesOf(user.id, user.deviceId)), { anyPlan: true });
