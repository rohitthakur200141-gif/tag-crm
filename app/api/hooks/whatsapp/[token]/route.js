import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { channelByToken } from '@/lib/channels';
import { receiveWhatsApp } from '@/lib/inbound';
import { tooMany } from '@/lib/tokens';

// Meta calls this address (set in Meta → WhatsApp → Configuration → Webhook).
// GET: Meta checks the address with the verify token. POST: replies and delivery updates.
export async function GET(request, { params }) {
  if (tooMany(request, 'hook-wa', 300)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const { token } = await params;
  const ch = await channelByToken('whatsapp', token).catch(() => null);
  const sp = new URL(request.url).searchParams;
  if (!ch || sp.get('hub.mode') !== 'subscribe' || sp.get('hub.verify_token') !== ch.settings.verifyToken) return new Response('Not allowed', { status: 403 });
  return new Response(sp.get('hub.challenge') ?? '', { headers: { 'content-type': 'text/plain' } });
}

export async function POST(request, { params }) {
  if (tooMany(request, 'hook-wa', 300)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const { token } = await params;
  const ch = await channelByToken('whatsapp', token).catch(() => null);
  if (!ch) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const raw = await request.text();
  if (raw.length > 1_000_000) return NextResponse.json({ error: 'Too large.' }, { status: 413 });
  // With the app secret saved, only deliveries signed by Meta are accepted.
  if (ch.secrets.appSecret) {
    const sig = request.headers.get('x-hub-signature-256') ?? '';
    const want = 'sha256=' + crypto.createHmac('sha256', ch.secrets.appSecret).update(raw).digest('hex');
    if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return NextResponse.json({ error: 'Bad signature.' }, { status: 401 });
  }
  let body;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Not JSON.' }, { status: 400 }); }
  try { await receiveWhatsApp(ch.companyId, body); }
  catch (e) { console.error('whatsapp hook', e); }
  // Always 200, or Meta keeps retrying.
  return NextResponse.json({ ok: true });
}
