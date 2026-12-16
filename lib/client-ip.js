import 'server-only';

// Best guess at the caller's address, for rate limits only.
export const clientIp = request =>
  request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';
