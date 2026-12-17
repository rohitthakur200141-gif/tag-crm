// GPS check-in for visits and meetings: shared by the server and the browser.

export const RADII = [[200, '200 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km']];
// How early before the booked time, and how late after it, someone may check in.
export const EARLY_HOURS = 3;
export const LATE_HOURS = 12;
// Readings less accurate than this (metres) are refused: usually Location is off or the phone has no GPS fix yet.
export const MAX_ACCURACY = 1500;

export function fieldOf(raw) {
  const s = raw ?? {};
  return { on: s.on === true, required: s.required === true, radius: RADII.some(([r]) => r === s.radius) ? s.radius : 500 };
}

const valid = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

// A map pin from what someone pasted: "28.6139, 77.2090", or a Google Maps link with the position in it
// (…/@28.6,77.2,17z, ?q=28.6,77.2, !3d28.6!4d77.2). Returns { lat, lng }, null for empty, or { error }.
export function parsePin(input) {
  const s = String(input ?? '').trim();
  if (!s) return null;
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const tries = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},\\s*${num}`),
    new RegExp(`[?&](?:q|query|ll|destination)=${num}(?:,|%2C)\\s*${num}`, 'i'),
    new RegExp(`^${num}\\s*[, ]\\s*${num}$`),
  ];
  for (const re of tries) {
    const m = s.match(re);
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2]);
      if (valid(lat, lng)) return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
    }
  }
  if (/goo\.gl|maps\.app/i.test(s)) return { error: 'Short map links can’t be read. Open the link, then copy the full address from the browser bar, or type the position like 28.6139, 77.2090.' };
  return { error: 'Paste a Google Maps link with the position in it, or type it like 28.6139, 77.2090.' };
}

export const pinText = (lat, lng) => (lat == null || lng == null ? '' : `${lat}, ${lng}`);
export const mapLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
export const distanceText = m => (m == null ? '' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

// Straight-line distance in metres.
export function distanceM(a, b) {
  const R = 6371e3, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
