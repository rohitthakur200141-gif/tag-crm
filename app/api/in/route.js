import { CORS, handle, keyFrom } from '@/lib/lead-intake';

// Leads sent to /api/in with the key in a header (X-API-Key, or Authorization: Bearer <key>), for Make, Pabbly and others.
export const POST = request => handle(request, keyFrom(request), 'POST');
export const GET = request => handle(request, keyFrom(request), 'GET');
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
