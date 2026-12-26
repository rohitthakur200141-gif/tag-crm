/** @type {import('next').NextConfig} */
export default {
  // Development only: let phones and tablets on the same Wi-Fi use the CRM at http://<laptop-ip>:3000.
  // Without this, Next.js blocks its dev scripts for other devices and forms can't work there.
  // Each * is one part of the address, so this covers home/office Wi-Fi addresses like 192.168.29.211.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.*.*.*'],
  // Development only: no round badge on top of the menu's bottom corner. Errors still show.
  devIndicators: false,
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'web-push'],
  // The phone app's service worker must never be cached, or phones keep an old one.
  async headers() {
    return [{ source: '/sw.js', headers: [
      { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
      { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
      { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
    ] }];
  },
};
