import { syncMandate } from '@/lib/autopay';
import { route, json, fail, readBody, text } from '@/lib/api';

// POST { ref } after coming back from Cashfree. The browser only says "I'm back"; Cashfree says whether it was approved.
export const POST = route(async ({ request, user }) => {
  const ref = text((await readBody(request))?.ref, 60);
  if (!/^tagsub_[0-9a-f]{32}$/.test(ref)) return fail('Auto-pay not found.', 404);
  const state = await syncMandate(ref, user.companyId).catch(e => { console.error('autopay check', e.message); return 'pending'; });
  return json({ state });
}, { auth: 'admin', anyPlan: true });
