import { NextResponse } from 'next/server';
import { finishGoogle, googleReady } from '@/lib/google';
import { siteUrl } from '@/lib/site';
import { tooMany } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

// Google sends people back here. The address must be listed in Google Cloud under "Authorised redirect URIs".
export async function GET(request) {
  const base = siteUrl(request);
  const sp = new URL(request.url).searchParams;
  if (!googleReady()) return NextResponse.redirect(`${base}/login`);
  if (tooMany(request, 'google', 30)) return NextResponse.redirect(`${base}/login?google=busy`);
  if (sp.get('error')) return NextResponse.redirect(`${base}/login?google=cancelled`);
  const ok = await finishGoogle(base, sp).catch(error => { console.error('Google sign-in failed:', error?.message ?? error); return null; });
  return NextResponse.redirect(ok ? `${base}/login/google` : `${base}/login?google=failed`);
}
