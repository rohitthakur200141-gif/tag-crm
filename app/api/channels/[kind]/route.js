import { route, json, fail, readBody } from '@/lib/api';
import { siteUrl } from '@/lib/site';
import { CHANNEL_KINDS, channelView, loadChannel, saveChannel } from '@/lib/channels';

// PUT { values: { field: value }, enabled?, clear?: [secret field] }: an admin connects or updates a channel.
// Leaving a secret blank keeps the saved one.
export const PUT = route(async ({ request, user, params }) => {
  if (!CHANNEL_KINDS.includes(params.kind)) return fail('Not found.', 404);
  const r = await saveChannel(user.companyId, params.kind, await readBody(request) ?? {});
  if (r.error) return fail(r.error);
  return json({ view: channelView(params.kind, await loadChannel(user.companyId, params.kind), siteUrl(request)) });
}, { auth: 'admin', requires: 'active' });
