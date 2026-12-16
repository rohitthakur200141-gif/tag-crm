import 'server-only';
import { query } from './db';

// The robot's greeting clips (see schema v19).
export const SLOTS = ['morning', 'afternoon', 'evening', 'any'];
export const MAX_BYTES = 3 * 1024 * 1024;
export const slotFor = hour => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening');

// What the file really is, from its first bytes (not its name): MP3, M4A/MP4, WAV, WebM or OGG.
export function audioType(b) {
  const at = (i, s) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (at(4, 'ftyp')) return 'audio/mp4';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'audio/wav';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (at(0, 'OggS')) return 'audio/ogg';
  return null;
}

export async function listClips(companyId) {
  const { rows } = await query(
    `SELECT slot, size, seconds::float AS seconds, updated_at AS "updatedAt" FROM greeting_clips WHERE company_id = $1`, [companyId]);
  return rows;
}

// The clip to play at this hour: the one for this time of day, else the "any time" one. null when there is none.
export async function clipForHour(companyId, hour) {
  const want = slotFor(hour);
  const { rows } = await query(
    `SELECT slot, extract(epoch FROM updated_at)::bigint AS v FROM greeting_clips WHERE company_id = $1 AND slot IN ($2, 'any')`, [companyId, want]);
  const row = rows.find(r => r.slot === want) ?? rows.find(r => r.slot === 'any');
  return row ? { slot: row.slot, url: `/api/company/greetings/${row.slot}?v=${row.v}` } : null;
}
