import { NextResponse } from 'next/server';
import { route, json, fail, readBody, text } from '@/lib/api';

// Ask TAG's voice. If ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID are set (for example a clone
// of the owner's own voice made in ElevenLabs), speech is made there. Otherwise the browser's
// best built-in voice is used, and this route only says so.
const configured = () => Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID);

export const GET = route(async () => json({ cloned: configured() }));

// POST /api/ai/voice { text } → audio/mpeg
export const POST = route(async ({ request }) => {
  if (!configured()) return fail('No custom voice is set up.', 404);
  const words = text((await readBody(request))?.text, 1500);
  if (!words) return fail('Nothing to say.');
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID)}`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text: words, model_id: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2' }),
  });
  if (!response.ok) {
    console.error('Voice request failed:', response.status, await response.text().catch(() => ''));
    return fail('The custom voice is not available right now.', 502);
  }
  return new NextResponse(response.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } });
});
