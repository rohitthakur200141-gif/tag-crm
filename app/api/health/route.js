import { query } from '@/lib/db';
import { aiConfigured } from '@/lib/ai';
import { emailConfigured } from '@/lib/email';
import { googleReady } from '@/lib/google';
import { tagVoiceReady } from '@/lib/tag-voice';
import { tooMany } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

// For the hosting provider's health check and uptime monitors. Reveals no data.
export async function GET(request) {
  if (tooMany(request, 'health', 60)) return Response.json({ error: 'Too many requests.' }, { status: 429 });
  const started = Date.now();
  try {
    await query('SELECT 1');
    return Response.json({
      ok: true, db: 'up', ms: Date.now() - started,
      email: emailConfigured(), google: googleReady(), ai: aiConfigured(), voice: tagVoiceReady(), appUrl: Boolean(process.env.APP_URL),
    }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ ok: false, db: 'down' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
