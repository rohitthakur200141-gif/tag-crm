import { NextResponse } from 'next/server';
import { route, json, fail, readBody, text } from '@/lib/api';
import { tagSpeech, tagVoiceReady } from '@/lib/tag-voice';

// Ask TAG's voice. If ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID are set (for example a clone
// of the owner's own voice made in ElevenLabs), speech is made there. Otherwise this
// server speaks with TAG's own voice (lib/tag-voice.js). Without either, the browser uses its best built-in voice.
const configured = () => Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID);

export const GET = route(async () => json({ cloned: configured(), tag: !configured() && tagVoiceReady() }));

// POST /api/ai/voice { text } → audio/mpeg (custom voice) or audio/wav (TAG's voice, a sentence or two at a time)
export const POST = route(async ({ request }) => {
  if (!configured()) {
    const words = text((await readBody(request))?.text, 400);
    if (!words) return fail('Nothing to say.');
    const sound = await tagSpeech(words, request.signal);
    if (!sound) return fail('The voice is busy or not set up.', 503);
    return new NextResponse(sound, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' } });
  }
  const words = text((await readBody(request))?.text, 1500);
  if (!words) return fail('Nothing to say.');
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID)}`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text: words, model_id: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2' }),
    signal: AbortSignal.timeout(30000),
  }).catch(() => null);
  if (!response) return fail('The custom voice is not available right now.', 502);
  if (!response.ok) {
    console.error('Voice request failed:', response.status, await response.text().catch(() => ''));
    return fail('The custom voice is not available right now.', 502);
  }
  return new NextResponse(response.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } });
});
