import { query } from '@/lib/db';
import { route, json, fail } from '@/lib/api';
import { audit } from '@/lib/audit';
import { MAX_BYTES, SLOTS, audioType, listClips } from '@/lib/greetings';

const LABELS = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', any: 'any time' };

// GET: which greeting clips the company has. Everyone in the company (the robot needs to know).
export const GET = route(async ({ user }) => json({ clips: await listClips(user.companyId) }), { anyPlan: true });

// POST multipart { slot, file, seconds? }: an MP3, M4A, WAV, WebM or OGG up to 3 MB. Owners and admins.
export const POST = route(async ({ request, user }) => {
  let form;
  try { form = await request.formData(); } catch { return fail('The upload did not arrive. Please try again.'); }
  const slot = String(form.get('slot') ?? '');
  if (!SLOTS.includes(slot)) return fail('Choose morning, afternoon, evening or any time.');
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail('Choose an audio file.');
  if (file.size > MAX_BYTES) return fail('Keep the greeting under 3 MB (about 30 seconds).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = audioType(bytes);
  if (!mime) return fail('Use an MP3, M4A, WAV, WebM or OGG audio file.');
  const seconds = Number(form.get('seconds'));
  const secs = Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.round(seconds * 10) / 10, 9999) : null;
  if (secs && secs > 60) return fail('Keep the greeting under 60 seconds.');
  await query(
    `INSERT INTO greeting_clips (company_id, slot, mime, data, size, seconds, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (company_id, slot) DO UPDATE SET mime = $3, data = $4, size = $5, seconds = $6, updated_by = $7, updated_at = now()`,
    [user.companyId, slot, mime, bytes, bytes.length, secs, user.id]);
  audit(user, 'settings.change', `Robot greeting (${LABELS[slot]}) uploaded`);
  return json({ ok: true, clips: await listClips(user.companyId) });
}, { auth: 'admin', anyPlan: true, upload: true });

// DELETE ?slot=: removes that clip.
export const DELETE = route(async ({ request, user }) => {
  const slot = new URL(request.url).searchParams.get('slot');
  if (!SLOTS.includes(slot)) return fail('Choose which greeting to remove.');
  await query('DELETE FROM greeting_clips WHERE company_id = $1 AND slot = $2', [user.companyId, slot]);
  audit(user, 'settings.change', `Robot greeting (${LABELS[slot]}) removed`);
  return json({ ok: true, clips: await listClips(user.companyId) });
}, { auth: 'admin', anyPlan: true });
