import 'server-only';

// The caller's address, for rate limits. Our web server (nginx) adds it as the last one in the list; the ones before it are
// whatever the caller wrote there, so they could be made up to get around a limit.
export const clientIp = request =>
  request.headers.get('x-forwarded-for')?.split(',').at(-1).trim() || request.headers.get('x-real-ip') || 'local';
