// Runs once, when the server starts. It begins the every-minute work: reminders, follow-ups, email summaries, payment checks.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./lib/scheduler')).startClock();
}
