import 'server-only';
import { after } from 'next/server';
import { processDrips, processTimeTriggers } from './automations';
import { processSummaries } from './summary';
import { processSla } from './sla';
import { processDuesAndRenewals } from './after-sale';
import { processPush } from './push';
import { startRetries } from './retry';
import { processRealty } from './realty';
import { processRetention } from './privacy';
import { catchUpPayments } from './billing';
import { processAutopay } from './autopay';

// Background work that must happen on time: reminders to phones, drip messages, time-based automations and the email summaries.
// A production server does it every minute by itself, from the moment it starts (startClock, called by instrumentation.js), also when
// nobody has TAG CRM open. With CRON_SECRET set, a cron calling /api/cron/tick does it instead (for more than one server).
// While developing it runs, at most once a minute, whenever someone has TAG CRM open.
// SCHEDULER=off stops all of it. Use that for a copy of real data, or the copy would send messages to real people.
const g = globalThis;
const off = () => process.env.SCHEDULER === 'off';

export async function runTick() {
  const start = Date.now();
  // A run that hangs for ten minutes (a server that never answers) must not stop all the later ones.
  if (g.__tagTickRunning && start - g.__tagTickRunning < 600_000) return { skipped: true };
  g.__tagTickRunning = start;
  const done = {};
  // Each job on its own: a problem in one never holds up the others.
  const job = async (name, work) => { done[name] = await work().catch(e => { console.error('scheduler', name, e); return 0; }); };
  try {
    // First: a plan someone paid for.
    await job('payments', catchUpPayments);
    await job('autopay', processAutopay);
    await job('retries', startRetries);
    await job('drips', processDrips);
    await job('rules', processTimeTriggers);
    await job('summaries', processSummaries);
    await job('sla', processSla);
    await job('dues', processDuesAndRenewals);
    await job('realty', processRealty);
    await job('retention', processRetention);
    // Last, so reminders made above (dues, response time…) are pushed in the same run.
    await job('pushed', processPush);
    return done;
  } finally {
    if (g.__tagTickRunning === start) g.__tagTickRunning = 0;
    g.__tagTickAt = Date.now();
  }
}

export function startClock() {
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build' || process.env.CRON_SECRET || off() || g.__tagClock) return;
  g.__tagClock = setInterval(() => { runTick().catch(e => console.error('scheduler', e)); }, 60_000);
  g.__tagClock.unref?.();
}
// Whether the work runs every minute no matter what (or only while someone has the CRM open).
export const everyMinute = () => Boolean(process.env.CRON_SECRET || g.__tagClock);

export function maybeTick() {
  if (process.env.CRON_SECRET || g.__tagClock || off()) return;
  if (Date.now() - (g.__tagTickAt ?? 0) < 55_000) return;
  g.__tagTickAt = Date.now();
  const run = () => runTick().catch(e => console.error('scheduler', e));
  try { after(run); } catch { run(); }
}
