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

// Background work that must happen on time: drip messages, time-based automations and the email summaries.
// In production a cron calls /api/cron/tick every minute (with CRON_SECRET). Without CRON_SECRET,
// the work also runs, at most once a minute, whenever someone has TAG CRM open (fine for one server).
const g = globalThis;

export async function runTick() {
  if (g.__tagTickRunning) return { skipped: true };
  g.__tagTickRunning = true;
  try {
    // First, and on its own: a problem elsewhere must never hold up a plan someone paid for.
    const payments = await catchUpPayments().catch(e => { console.error('payments', e); return 0; });
    const autopay = await processAutopay().catch(e => { console.error('autopay', e); return 0; });
    const retries = await startRetries();
    const drips = await processDrips();
    const rules = await processTimeTriggers();
    const summaries = await processSummaries();
    const sla = await processSla();
    const dues = await processDuesAndRenewals();
    const realty = await processRealty();
    const retention = await processRetention();
    // Last, so reminders made above (dues, response time…) are pushed in the same run.
    const pushed = await processPush();
    return { payments, autopay, retries, drips, rules, summaries, sla, dues, realty, retention, pushed };
  } finally {
    g.__tagTickRunning = false;
    g.__tagTickAt = Date.now();
  }
}

export function maybeTick() {
  if (process.env.CRON_SECRET) return;
  if (g.__tagTickRunning || Date.now() - (g.__tagTickAt ?? 0) < 55_000) return;
  g.__tagTickAt = Date.now();
  const run = () => runTick().catch(e => console.error('scheduler', e));
  try { after(run); } catch { run(); }
}
