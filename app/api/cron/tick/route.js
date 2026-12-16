import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { runTick } from '@/lib/scheduler';
import { tooMany } from '@/lib/tokens';

// Called every minute by a cron (on AWS: EventBridge → this URL) with "Authorization: Bearer <CRON_SECRET>".
// Sends due drip messages and runs time-based automations (missed callbacks, idle leads).
async function handle(request) {
  if (tooMany(request, 'cron', 30)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Set CRON_SECRET to use this.' }, { status: 503 });
  } else {
    const given = Buffer.from(request.headers.get('authorization') ?? '');
    const want = Buffer.from('Bearer ' + secret);
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return NextResponse.json({ error: 'Not allowed.' }, { status: 401 });
  }
  try { return NextResponse.json({ ok: true, ...(await runTick()) }); }
  catch (e) { console.error('cron', e); return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 }); }
}
export const GET = handle;
export const POST = handle;
