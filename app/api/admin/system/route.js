import { randomUUID } from 'node:crypto';
import { route, json, fail, readBody, text } from '@/lib/api';
import { adminLog, helpers, system } from '@/lib/admin';
import { saveNotice, savedNotice } from '@/lib/notice';
import { isDay } from '@/lib/admin-kinds';

// GET: how the server is doing, the message shown to all customers, and who can open this panel.
export const GET = route(async () => {
  const [state, notice, people] = await Promise.all([system(), savedNotice(), helpers()]);
  return json({ ...state, notice, helpers: people });
}, { auth: 'platform' });

// POST { text, important?, until? }: shows a message to every customer. An empty text takes it down.
export const POST = route(async ({ request, user }) => {
  const b = (await readBody(request)) ?? {}, message = text(b.text, 300).replace(/\s+/g, ' ');
  if (!message) {
    await saveNotice(null);
    await adminLog(user, 'notice.off', 'Message to all customers taken down');
    return json({ ok: true, message: 'The message is taken down.' });
  }
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10), until = b.until || null;
  if (until && (!isDay(until) || until < today)) return fail('Choose a last day: today or later.');
  await saveNotice({ id: randomUUID().slice(0, 8), text: message, important: b.important === true, until });
  await adminLog(user, 'notice.on', message);
  return json({ ok: true, message: 'Every customer now sees this message.' });
}, { auth: 'platform' });
