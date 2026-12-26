import 'server-only';
import { leadsOthers, seesAll, visibleIds } from './auth';
import { callsReport, leadsReport, pipelineReport, liveTeam, today, zoneOf } from './analytics';
import { buildReport } from './reports';
import { money } from './deals';
import { PLAN_NAMES } from './plans';

// Report numbers for Ask TAG, in a shape that is easy to say out loud.
// Owners and admins hear about the whole company; everyone else about their own work.

export const PERIODS = ['today', 'yesterday', 'this_week', 'last_7_days', 'this_month', 'last_month', 'last_30_days'];
export const TOPICS = ['overview', 'sales', 'pipeline', 'calls', 'leads', 'sources', 'team'];
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const LABEL = { today: 'today', yesterday: 'yesterday', this_week: 'this week', last_7_days: 'in the last 7 days', this_month: 'this month', last_month: 'last month', last_30_days: 'in the last 30 days' };

export function periodRange(period, zone) {
  const t = today(zone);
  const dow = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
  switch (period) {
    case 'today': return { from: t, to: t };
    case 'yesterday': return { from: addDays(t, -1), to: addDays(t, -1) };
    case 'this_week': return { from: addDays(t, -dow), to: t };
    case 'last_7_days': return { from: addDays(t, -6), to: t };
    case 'last_month': { const first = t.slice(0, 8) + '01'; const end = addDays(first, -1); return { from: end.slice(0, 8) + '01', to: end }; }
    case 'last_30_days': return { from: addDays(t, -29), to: t };
    default: return { from: t.slice(0, 8) + '01', to: t };
  }
}

// From a question in plain words: which period and topic. Used by the built-in rules (no Claude key).
export function readQuestion(q) {
  const period = /\btoday\b/.test(q) ? 'today' : /\byesterday\b/.test(q) ? 'yesterday' : /\blast month\b|\bprevious month\b/.test(q) ? 'last_month'
    : /\bthis week\b|\bweek\b/.test(q) ? 'this_week' : /\blast 7\b|\bpast week\b/.test(q) ? 'last_7_days' : /\blast 30\b/.test(q) ? 'last_30_days' : 'this_month';
  const topic = /\bpipeline\b|\bopen deals?\b|\bforecast\b/.test(q) ? 'pipeline'
    : /\bsources?\b|\bwhere .* leads? come\b|\bwhich (portal|ad|channel)\b|\bbest source\b/.test(q) ? 'sources'
    : /\b(sales|revenue|profit|loss|won|earn|business|target)\b/.test(q) ? 'sales'
    : /\bcalls?\b|\bconnect(ed|ion)? rate\b|\btalk time\b/.test(q) ? 'calls'
    : /\bleads?\b|\bconver(t|ted|sion)\b|\buntouched\b|\bfunnel\b/.test(q) ? 'leads' : 'overview';
  return { period, topic };
}

export function isReportQuestion(q) {
  return /\b(pipeline|sales|revenue|profit|loss|won|conversion|converted|source|sources|forecast|target|win rate|connect rate|talk time|untouched|funnel)\b/.test(q)
    || /\bhow many (calls|leads|deals)\b/.test(q) || /\b(calls?|leads?|deals?)\b.*\b(this|last) (week|month)\b/.test(q);
}

// Returns { facts, say }: facts for Claude, `say` as a ready sentence for the rules.
export async function reportFacts(user, { topic = 'overview', period = 'this_month' } = {}) {
  const zone = zoneOf(user);
  const p = PERIODS.includes(period) ? period : 'this_month';
  const range = periodRange(p, zone);
  const everyone = leadsOthers(user);
  const person = seesAll(user) ? null : everyone ? visibleIds(user) : [user.id];
  const who = seesAll(user) ? 'The team' : everyone ? 'Your team' : 'You';
  const when = LABEL[p];
  const facts = { period: when, from: range.from, to: range.to, scope: seesAll(user) ? 'whole company' : everyone ? 'your teams' : 'only your own work' };
  const says = [];

  if (topic === 'team') {
    if (!everyone || !user.access.features.team) return { facts: { error: `Only managers on the ${PLAN_NAMES.team} plan see the team view.` }, say: `Only managers on the ${PLAN_NAMES.team} plan can see the team.` };
    const live = await liveTeam(user, person);
    facts.team = live.people.map(m => ({ name: m.name, callsToday: m.calls, connectedToday: m.connected, state: m.state, missedCallbacks: m.missed, overdueTasks: m.lateTasks }));
    says.push(`${live.summary.active} of ${live.summary.people} are calling now. ${live.summary.calls} calls today, ${live.summary.missed} missed callbacks.`);
    return { facts, say: says.join(' ') };
  }
  if (['overview', 'sales'].includes(topic)) {
    // Money: from the month report when the period is a whole month, otherwise from won deals in the range.
    const deals = await pipelineReport(user, { ...range, person });
    facts.sales = { dealsWon: deals.summary.won, salesValue: deals.summary.wonValue, dealsLost: deals.summary.lost, winRate: deals.summary.winRate, averageDeal: deals.summary.averageDeal };
    if (p === 'this_month' || p === 'last_month') {
      const m = await buildReport(user, { month: range.from.slice(0, 7), person });
      Object.assign(facts.sales, { costs: m.summary.dealCost + m.summary.expenses, profitOrLoss: m.summary.profit, target: m.summary.target });
      says.push(`${who} won ${deals.summary.won} deal${deals.summary.won === 1 ? '' : 's'} worth ${money(deals.summary.wonValue, true)} ${when}${m.summary.target ? `, ${Math.round((m.summary.revenue / m.summary.target) * 100)}% of the target` : ''}. ${m.summary.profit < 0 ? 'Loss' : 'Profit'} so far: ${money(Math.abs(m.summary.profit), true)}.`);
    } else says.push(`${who} won ${deals.summary.won} deal${deals.summary.won === 1 ? '' : 's'} worth ${money(deals.summary.wonValue, true)} ${when}.`);
  }
  if (['overview', 'pipeline'].includes(topic)) {
    const deals = await pipelineReport(user, { ...range, person });
    facts.pipeline = { openDeals: deals.summary.openDeals, openValue: deals.summary.openValue, likelyValue: deals.summary.weighted,
      byStage: deals.byStage.filter(s => s.deals).map(s => ({ stage: s.stage, deals: s.deals, value: s.value })), salesCycleDays: deals.summary.cycleDays };
    says.push(`Open pipeline: ${deals.summary.openDeals} deal${deals.summary.openDeals === 1 ? '' : 's'} worth ${money(deals.summary.openValue, true)}, about ${money(deals.summary.weighted, true)} likely by stage.`);
  }
  if (['overview', 'calls'].includes(topic)) {
    const c = await callsReport(user, { ...range, person });
    facts.calls = { calls: c.summary.calls, connected: c.summary.connected, connectRate: c.summary.connectRate, talkMinutes: Math.round(c.summary.talkSeconds / 60),
      byPerson: everyone ? c.people.filter(x => x.calls).map(x => ({ name: x.name, calls: x.calls, connectRate: x.connectRate })) : undefined };
    says.push(`${c.summary.calls} call${c.summary.calls === 1 ? '' : 's'} ${when}${c.summary.calls ? `, ${c.summary.connectRate}% connected` : ''}.`);
  }
  if (['overview', 'leads', 'sources'].includes(topic)) {
    const l = await leadsReport(user, { ...range, person });
    facts.leads = { newLeads: l.summary.leads, nowWon: l.summary.converted, neverCalled: l.summary.untouched };
    if (topic === 'sources') {
      facts.sources = l.sources.slice(0, 8).map(s => ({ source: s.source, leads: s.leads, won: s.converted, conversionRate: s.conversionRate, revenue: s.revenue }));
      const best = [...l.sources].filter(s => s.leads >= 1).sort((a, b) => b.revenue - a.revenue || b.conversionRate - a.conversionRate)[0];
      says.push(l.sources.length ? `${l.summary.leads} new leads ${when}. ${l.sources.slice(0, 3).map(s => `${s.source}: ${s.leads}`).join(', ')}.${best ? ` Best: ${best.source}, ${best.conversionRate}% converted${best.revenue ? `, ${money(best.revenue, true)} won` : ''}.` : ''}` : `No new leads ${when}.`);
    } else says.push(`${l.summary.leads} new lead${l.summary.leads === 1 ? '' : 's'} ${when}, ${l.summary.converted} won so far. ${l.summary.untouched} open lead${l.summary.untouched === 1 ? ' has' : 's have'} never been called.`);
  }
  return { facts, say: says.join(' ') };
}
