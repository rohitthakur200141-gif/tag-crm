import { route, json } from '@/lib/api';
import { agenda, briefingScript, cleanOffset, cleanZone } from '@/lib/agent';
import { clipForHour } from '@/lib/greetings';

// GET /api/ai/agenda?tzOffset=-330&tz=Asia/Kolkata
// Today's plan for the signed-in user, plus the morning briefing to read aloud.
export const GET = route(async ({ request, user }) => {
  const params = new URL(request.url).searchParams;
  const offset = cleanOffset(params.get('tzOffset'));
  const zone = cleanZone(params.get('tz') || user.timeZone || 'Asia/Kolkata');
  const plan = await agenda(user, { offset, zone });
  const hour = new Date(Date.now() - offset * 6e4).getUTCHours();
  // A recorded greeting (Settings → Robot greeting) plays first; then the rest is spoken.
  const greetingClip = await clipForHour(user.companyId, hour);
  return json({ ...plan, briefing: briefingScript(plan, hour, { afterClip: Boolean(greetingClip) }), greetingClip });
});
