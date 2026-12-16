import { NextResponse } from 'next/server';
import { channelByToken } from '@/lib/channels';
import { readCallback, saveCallResult, twilioSignatureOk } from '@/lib/telephony';
import { fireWebhooks } from '@/lib/webhooks';
import { tooMany } from '@/lib/tokens';

// Exotel and Twilio call this when a call ends (and Twilio again when the recording is ready).
export async function POST(request, { params }) {
  if (tooMany(request, 'hook-tel', 300)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const { token } = await params;
  const ch = await channelByToken('telephony', token).catch(() => null);
  if (!ch) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const type = request.headers.get('content-type') ?? '';
  let p = {};
  try {
    if (type.includes('application/json')) p = await request.json();
    else p = Object.fromEntries(new URLSearchParams(await request.text()));
  } catch { return NextResponse.json({ error: 'Unreadable.' }, { status: 400 }); }
  const url = new URL(request.url);
  if (ch.settings.provider === 'twilio') {
    // Twilio signs the public address it called, which behind a proxy may differ from request.url.
    const publicUrl = process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, '') + url.pathname + url.search : url.href;
    if (!twilioSignatureOk(ch.secrets.apiToken, publicUrl, p, request.headers.get('x-twilio-signature'))) return NextResponse.json({ error: 'Bad signature.' }, { status: 401 });
  }
  const result = readCallback(ch.settings.provider, p, url.searchParams.get('kind'));
  const call = await saveCallResult(ch.companyId, result).catch(e => { console.error('telephony hook', e); return null; });
  if (call && result.status) fireWebhooks(ch.companyId, 'call.completed', { callId: call.id, leadId: call.leadId, status: call.status, durationSec: call.durationSec, recording: call.hasRecording });
  return NextResponse.json({ ok: true });
}
