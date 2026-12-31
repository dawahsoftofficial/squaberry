// Runs once when the site's server starts. Emails forwarded to TASKS_EMAIL are looked for from here
// (lib/email-watch.ts); without that setting nothing starts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.TASKS_EMAIL) return;
  const { startEmailWatch } = await import('./lib/email-watch');
  startEmailWatch();
}
