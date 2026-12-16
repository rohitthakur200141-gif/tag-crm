import { isAdmin } from '@/lib/auth';
import { route, json } from '@/lib/api';
import { siteUrl } from '@/lib/site';
import { CHANNEL_FIELDS, CHANNEL_KINDS, channelStatus, channelView, loadChannel } from '@/lib/channels';

// GET: which channels work (everyone, for the lead screen). Admins also get each connection's settings
// (never the secrets, only whether each is set) and the addresses to paste into Meta / the telephony provider.
export const GET = route(async ({ request, user }) => {
  const status = await channelStatus(user.companyId);
  if (!isAdmin(user)) return json({ status });
  const base = siteUrl(request);
  const views = {};
  for (const kind of CHANNEL_KINDS) views[kind] = channelView(kind, await loadChannel(user.companyId, kind), base);
  return json({ status, views, fields: CHANNEL_FIELDS, publicUrl: Boolean(process.env.APP_URL) || !/localhost|127\.0\.0\.1/.test(base) });
}, { anyPlan: true });
