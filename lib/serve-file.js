import 'server-only';
import { NextResponse } from 'next/server';

// Sends a stored brochure or photo. Types were checked on upload; nosniff keeps browsers honest.
export function serveFile(file, { download = false, cache = 'private, max-age=3600' } = {}) {
  const safe = file.name.replace(/[^\w .()-]/g, '_');
  return new NextResponse(file.data, {
    headers: {
      'content-type': file.mime,
      'content-length': String(file.size),
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'self'",
      'cache-control': cache,
    },
  });
}

// A company logo (checked to be an image when uploaded).
export function logoResponse(row) {
  return new NextResponse(row.logo, {
    headers: {
      'content-type': row.logo_mime, 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'", 'cache-control': 'public, max-age=86400',
    },
  });
}
