import 'server-only';
import { randomBytes } from 'node:crypto';
import { query } from './db';
import { isAdmin } from './auth';
import { text } from './api';

// Property library: each property has details, brochures (PDF) and photos, and can be
// shared on WhatsApp as a link to a public page. Every share remembers the lead it went to.

export const LIMITS = {
  brochure: { max: 25 * 1024 * 1024, label: '25 MB' },
  image: { max: 8 * 1024 * 1024, label: '8 MB' },
  filesPerProperty: 40,
};

// Only these types are stored and served, checked by their first bytes, not by the name.
export function sniff(bytes) {
  const b = bytes;
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export const newToken = () => randomBytes(12).toString('base64url');

const COLUMNS = `p.id, p.name, p.kind, p.price, p.location, p.map_url AS "mapUrl", p.features, p.description,
  p.keep_until AS "keepUntil", p.cover_file_id AS "coverFileId", p.created_by AS "createdBy",
  u.name AS "createdByName", p.created_at AS "createdAt", p.updated_at AS "updatedAt"`;

async function filesFor(ids) {
  if (!ids.length) return new Map();
  const { rows } = await query(
    `SELECT id, property_id AS "propertyId", kind, name, mime, size, created_at AS "createdAt"
       FROM property_files WHERE property_id = ANY($1::uuid[]) ORDER BY created_at`, [ids]);
  const map = new Map();
  for (const f of rows) { if (!map.has(f.propertyId)) map.set(f.propertyId, []); map.get(f.propertyId).push(f); }
  return map;
}

function shape(p, files = []) {
  const images = files.filter(f => f.kind === 'image');
  const cover = images.find(f => f.id === p.coverFileId) ?? images[0] ?? null;
  return {
    ...p,
    features: Array.isArray(p.features) ? p.features : [],
    brochures: files.filter(f => f.kind === 'brochure'),
    images,
    coverId: cover?.id ?? null,
    expired: Boolean(p.keepUntil && new Date(p.keepUntil).getTime() < Date.now()),
  };
}

export async function listProperties(user) {
  const { rows } = await query(
    `SELECT ${COLUMNS},
        (SELECT count(*)::int FROM property_shares s WHERE s.property_id = p.id AND s.sent_at IS NOT NULL) AS shares,
        (SELECT coalesce(sum(s.opens), 0)::int FROM property_shares s WHERE s.property_id = p.id) AS opens
       FROM properties p LEFT JOIN users u ON u.id = p.created_by
      WHERE p.company_id = $1 ORDER BY p.created_at DESC LIMIT 500`, [user.companyId]);
  const files = await filesFor(rows.map(r => r.id));
  return rows.map(r => shape(r, files.get(r.id)));
}

export async function findProperty(user, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const { rows: [row] } = await query(
    `SELECT ${COLUMNS} FROM properties p LEFT JOIN users u ON u.id = p.created_by WHERE p.id = $1 AND p.company_id = $2`,
    [id, user.companyId]);
  if (!row) return null;
  const files = await filesFor([row.id]);
  return shape(row, files.get(row.id));
}

// Whoever added a property, and admins, may change or delete it.
export const canEdit = (user, property) => isAdmin(user) || property.createdBy === user.id;

const url = v => {
  const s = text(v, 1000);
  if (!s) return '';
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
};

// Cleans the editable fields of a property. Returns { values } or { error }.
export function cleanProperty(body, { partial = false } = {}) {
  const values = {};
  const has = k => !partial || Object.hasOwn(body ?? {}, k);
  if (has('name')) {
    values.name = text(body?.name, 140);
    if (!values.name) return { error: 'Give the property a name.' };
  }
  if (has('kind')) values.kind = text(body?.kind, 140);
  if (has('price')) values.price = text(body?.price, 100);
  if (has('location')) values.location = text(body?.location, 300);
  if (has('mapUrl')) {
    values.map_url = url(body?.mapUrl);
    if (text(body?.mapUrl, 1000) && !values.map_url) return { error: 'The map link must start with https://' };
  }
  if (has('features')) {
    const list = Array.isArray(body?.features) ? body.features : String(body?.features ?? '').split('\n');
    values.features = JSON.stringify(list.map(f => text(String(f), 120)).filter(Boolean).slice(0, 30));
  }
  if (has('description')) values.description = text(body?.description, 4000);
  if (has('keepUntil')) {
    if (!body?.keepUntil) values.keep_until = null;
    else {
      const d = new Date(body.keepUntil);
      if (Number.isNaN(d.getTime())) return { error: 'The “keep until” date is not valid.' };
      values.keep_until = d;
    }
  }
  if (has('coverFileId')) values.cover_file_id = /^[0-9a-f-]{36}$/i.test(String(body?.coverFileId)) ? body.coverFileId : null;
  return { values };
}

export const mapLink = p => p.mapUrl || (p.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.location)}` : '');

// ---------- reading a brochure: fill the details from its text ----------

const AMENITIES = [
  'Swimming pool', 'Clubhouse', 'Gym', 'Gymnasium', 'Kids play area', 'Children’s play area', 'Jogging track', 'Garden', 'Landscaped garden',
  'Power backup', '24x7 security', 'CCTV', 'Lift', 'Covered parking', 'Car parking', 'Indoor games', 'Badminton court', 'Tennis court',
  'Basketball court', 'Yoga deck', 'Party hall', 'Multipurpose hall', 'Senior citizen area', 'Rainwater harvesting', 'Solar', 'Intercom',
  'Gated community', 'Vastu compliant', 'Amphitheatre', 'Co-working space', 'Spa', 'Sauna', 'EV charging', 'Pet park', 'Cricket pitch',
];

const CITIES = ['Mumbai', 'Navi Mumbai', 'Thane', 'Pune', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Chennai', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon',
  'Noida', 'Greater Noida', 'Ghaziabad', 'Faridabad', 'Kolkata', 'Ahmedabad', 'Surat', 'Vadodara', 'Jaipur', 'Lucknow', 'Chandigarh', 'Mohali',
  'Indore', 'Bhopal', 'Nagpur', 'Nashik', 'Goa', 'Kochi', 'Coimbatore', 'Visakhapatnam', 'Dehradun', 'Panchkula', 'Zirakpur', 'Raipur'];

// "… Apartments in Baner, Pune" → "Baner, Pune"; otherwise the first big city named.
function findLocation(t) {
  const city = `(${CITIES.join('|')})`;
  const near = t.match(new RegExp(`\\b(?:in|at|near)\\s+([A-Z][\\w.]*(?:\\s[A-Z][\\w.]*){0,2}),\\s*${city}\\b`));
  if (near) return `${near[1]}, ${near[2]}`;
  const pair = t.match(new RegExp(`\\b([A-Z][\\w.]*(?:\\s[A-Z][\\w.]*){0,2}),\\s*${city}\\b`));
  if (pair && !/^(Apartments?|Villas?|Plots?|Flats?|Homes?)$/i.test(pair[1])) return `${pair[1]}, ${pair[2]}`;
  return t.match(new RegExp(`\\b${city}\\b`))?.[1] ?? '';
}

export function readBrochureText(raw) {
  const t = String(raw).replace(/\s+/g, ' ');
  const lower = t.toLowerCase();
  // "2 & 3 BHK", "2, 3 and 4 BHK", "2/3 BHK", "3BHK"
  const bhk = [...new Set([...t.matchAll(/\b((?:[1-6](?:\.5)?\s*(?:,|&|and|\/|or)\s*)*[1-6](?:\.5)?)\s*-?\s*BHK\b/gi)]
    .flatMap(m => m[1].match(/[1-6](?:\.5)?/g)))].sort();
  const kind = bhk.length ? `${bhk.length > 1 ? bhk.slice(0, -1).join(', ') + ' & ' + bhk.at(-1) : bhk[0]} BHK ${/villa/i.test(t) ? 'Villas' : /plot/i.test(t) ? 'Plots' : 'Apartments'}`
    : /\bplots?\b/i.test(t) ? 'Plots' : /\bvillas?\b/i.test(t) ? 'Villas' : /\b(office|shop|commercial)\b/i.test(t) ? 'Commercial spaces' : '';
  const priceMatch = t.match(/(?:₹|rs\.?|inr)\s*([\d.,]+)\s*(cr(?:ore)?s?|lakhs?|lacs?|l)\b/i) || t.match(/\b([\d.]+)\s*(cr(?:ore)?s?|lakhs?|lacs?)\b/i);
  const price = priceMatch ? `Starting ₹${priceMatch[1]} ${/^c/i.test(priceMatch[2]) ? 'Cr' : 'Lakh'}*` : '';
  const features = AMENITIES.filter(a => lower.includes(a.toLowerCase().replace('’', "'")) || lower.includes(a.toLowerCase()))
    .filter((a, i, all) => !all.some((b, j) => j !== i && b.length > a.length && b.toLowerCase().includes(a.toLowerCase())))
    .slice(0, 10);
  const rera = t.match(/\b(P\d{8,}|PR\/[A-Z0-9/]+|RERA\s*(?:No\.?|Reg(?:istration)?\.?\s*No\.?)\s*:?\s*[A-Z0-9/-]{6,})/i);
  if (rera) features.push('RERA: ' + rera[0].replace(/^RERA\s*(No\.?|Reg(istration)?\.?\s*No\.?)\s*:?\s*/i, ''));
  return { kind, price, location: findLocation(t), features, description: '' };
}

export async function sharesForLead(user, leadId) {
  const { rows } = await query(
    `SELECT s.id, s.sent_at AS "sentAt", s.opens, s.last_opened_at AS "lastOpenedAt", s.recommended, s.list_opens AS "listOpens", p.id AS "propertyId", p.name AS "propertyName", u.name AS "by"
       FROM property_shares s JOIN properties p ON p.id = s.property_id LEFT JOIN users u ON u.id = s.user_id
      WHERE s.lead_id = $1 AND s.company_id = $2 AND s.sent_at IS NOT NULL ORDER BY s.sent_at DESC, s.position LIMIT 100`,
    [leadId, user.companyId]);
  return rows;
}

// ---------- public page (opened by buyers from WhatsApp) ----------

export async function propertyForToken(token) {
  if (!/^[\w-]{10,40}$/.test(String(token))) return null;
  const { rows: [share] } = await query(
    `SELECT s.id AS "shareId", s.company_id AS "companyId", s.property_id AS "propertyId", s.lead_id AS "leadId", s.bundle, s.recommended,
            l.name AS "leadName", u.name AS "agentName", u.phone AS "agentPhone", c.name AS "companyName", (c.logo IS NOT NULL) AS "hasLogo", c.industry
       FROM property_shares s JOIN companies c ON c.id = s.company_id
       LEFT JOIN users u ON u.id = s.user_id LEFT JOIN leads l ON l.id = s.lead_id
      WHERE s.token = $1 AND c.blocked_at IS NULL`, [token]);
  if (!share) return null;
  const { rows: [row] } = await query(
    `SELECT ${COLUMNS} FROM properties p LEFT JOIN users u ON u.id = p.created_by WHERE p.id = $1`, [share.propertyId]);
  if (!row) return null;
  const files = await filesFor([row.id]);
  return { share, property: shape(row, files.get(row.id)) };
}

// Several properties sent together (/picks/<bundle>), in the order they were sent. Null when the link is wrong or all are deleted.
export async function bundleForToken(bundle) {
  if (!/^[\w-]{10,40}$/.test(String(bundle))) return null;
  const { rows } = await query(
    `SELECT s.token, s.recommended, s.property_id AS "propertyId", s.company_id AS "companyId",
            l.name AS "leadName", u.name AS "agentName", u.phone AS "agentPhone", c.name AS "companyName", (c.logo IS NOT NULL) AS "hasLogo", c.industry
       FROM property_shares s JOIN companies c ON c.id = s.company_id
       LEFT JOIN users u ON u.id = s.user_id LEFT JOIN leads l ON l.id = s.lead_id
      WHERE s.bundle = $1 AND c.blocked_at IS NULL ORDER BY s.position`, [bundle]);
  if (!rows.length) return null;
  const ids = rows.map(r => r.propertyId);
  const [{ rows: found }, files] = await Promise.all([
    query(`SELECT ${COLUMNS} FROM properties p LEFT JOIN users u ON u.id = p.created_by WHERE p.id = ANY($1::uuid[])`, [ids]), filesFor(ids)]);
  const byId = new Map(found.map(p => [p.id, shape(p, files.get(p.id))]));
  return { share: rows[0], items: rows.filter(r => byId.has(r.propertyId)).map(r => ({ token: r.token, recommended: r.recommended, property: byId.get(r.propertyId) })) };
}

const BOT = /bot|crawl|spider|preview|whatsapp|facebookexternalhit|telegram|slack|discord|skype|linkedin|twitter|embedly|curl|wget/i;

export async function countOpen(shareId, userAgent) {
  if (!userAgent || BOT.test(userAgent)) return;
  await query('UPDATE property_shares SET opens = opens + 1, last_opened_at = now() WHERE id = $1', [shareId]);
}

export async function countListOpen(bundle, userAgent) {
  if (!userAgent || BOT.test(userAgent)) return;
  await query('UPDATE property_shares SET list_opens = list_opens + 1 WHERE bundle = $1', [bundle]);
}
