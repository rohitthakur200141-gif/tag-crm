import { CORS, handle } from '@/lib/lead-intake';

// Leads sent to /api/in/<key>. The work is in lib/lead-intake.js.
export const POST = async (request, { params }) => handle(request, (await params).token, 'POST');
export const GET = async (request, { params }) => handle(request, (await params).token, 'GET');
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
