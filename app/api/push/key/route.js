import { route, json } from '@/lib/api';
import { vapidKeys } from '@/lib/push';

// GET: the public key a browser needs to subscribe to notifications.
export const GET = route(async () => json({ publicKey: (await vapidKeys()).publicKey }), { anyPlan: true });
