import 'server-only';

// The address buyers open. Set APP_URL in production (e.g. https://crm.yourcompany.com);
// otherwise the address this request came in on is used.
export function siteUrl(request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = request.headers;
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

// The address to put in emailed links (password reset, verification). In production this must
// come from APP_URL: taking it from the request would let someone send a victim a reset link that
// points at their own site. Returns null when it isn't safe to build one.
export function emailLinkBase(request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.NODE_ENV !== 'production' || process.env.EMAIL_LOG === '1') return siteUrl(request);
  console.error('Set APP_URL (e.g. https://crm.yourcompany.com) so password reset and verification emails can be sent.');
  return null;
}
