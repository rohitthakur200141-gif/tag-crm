import { NextResponse } from 'next/server';
import { googleReady, startGoogle } from '@/lib/google';
import { siteUrl } from '@/lib/site';
import { tooMany } from '@/lib/tokens';
import { INDUSTRIES } from '@/lib/industries';
import { isLang } from '@/lib/i18n/languages';

export const dynamic = 'force-dynamic';

// GET ?industry=&lang=: off to Google's sign-in page. industry and lang are kept for a new company.
export async function GET(request) {
  const base = siteUrl(request);
  if (!googleReady()) return NextResponse.redirect(`${base}/login`);
  if (tooMany(request, 'google', 30)) return NextResponse.redirect(`${base}/login?google=busy`);
  const sp = new URL(request.url).searchParams;
  const industry = Object.hasOwn(INDUSTRIES, sp.get('industry') ?? '') ? sp.get('industry') : undefined;
  return NextResponse.redirect(await startGoogle(base, { industry, language: isLang(sp.get('lang')) ? sp.get('lang') : undefined }));
}
