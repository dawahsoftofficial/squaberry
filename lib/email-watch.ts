import 'server-only';
import { ImapFlow } from 'imapflow';
import { clearOldEmails, handleEmail, mailbox, MAX_EMAIL_BYTES, tasksEmail, unhandled } from './email-tasks';

// Looks in the mailbox for emails sent to TASKS_EMAIL, every two minutes, from inside the site's own
// server (started by instrumentation.ts), so there is no extra service to run. It only reads: messages
// aren't moved, deleted or marked as read, and those sent to other addresses aren't opened.
// IMAP rather than a Zoho webhook, because a webhook carries neither the files nor the sender check.

const EVERY = 2 * 60_000;
const LOOK_BACK = 7 * 24 * 60 * 60_000; // so nothing is missed if the site or Zoho is down for a while
const PER_ROUND = 15;

type Watch = { started: boolean; busy: boolean; checkedAt: number; problem: string; failures: number; restUntil: number; cleared: number };
// On globalThis, because the pages that show this are bundled apart from the code that runs it.
const shared = globalThis as unknown as { squaberryEmailWatch?: Watch };
const watch = (shared.squaberryEmailWatch ??= { started: false, busy: false, checkedAt: 0, problem: '', failures: 0, restUntil: 0, cleared: 0 });

export const watchState = () => ({ checkedAt: watch.checkedAt, problem: watch.problem });

export function startEmailWatch(): void {
  if (watch.started || !tasksEmail()) return;
  watch.started = true;
  setTimeout(() => void round(), 15_000).unref();
  setInterval(() => void round(), EVERY).unref();
}

async function round(): Promise<void> {
  if (watch.busy || Date.now() < watch.restUntil) return;
  watch.busy = true;
  try {
    await check();
    Object.assign(watch, { checkedAt: Date.now(), problem: '', failures: 0 });
    if (Date.now() - watch.cleared > 24 * 60 * 60_000) { watch.cleared = Date.now(); await clearOldEmails(); }
  } catch (error) {
    const refused = Boolean((error as { authenticationFailed?: boolean }).authenticationFailed);
    watch.failures += 1;
    watch.problem = refused ? 'Zoho refused the sign-in. Check that IMAP access is on for the mailbox, and its password.' : 'The mailbox couldn’t be reached. It will be tried again.';
    // Zoho locks an account that keeps failing to sign in, and the site sends its mail with the same one.
    watch.restUntil = Date.now() + (refused ? Math.min(12 * 60, 30 * 2 ** (watch.failures - 1)) : Math.min(30, 2 * watch.failures)) * 60_000;
    console.error('Tasks by email:', refused ? 'the mailbox refused the sign-in' : 'the mailbox could not be checked', error instanceof Error ? error.message : '');
  } finally {
    watch.busy = false;
  }
}

async function check(): Promise<void> {
  const address = tasksEmail();
  if (!address) return;
  const { host, port, user, password } = mailbox();
  const client = new ImapFlow({ host, port, secure: true, auth: { user, pass: password }, logger: false, disableAutoIdle: true, connectionTimeout: 20_000, greetingTimeout: 15_000, socketTimeout: 90_000, maxLiteralSize: MAX_EMAIL_BYTES + 1024 * 1024 });
  client.on('error', () => {}); // a dropped connection also fails the call that was waiting; without this it would end the server
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const box = client.mailbox;
      if (!box) throw new Error('The inbox could not be opened.');
      const since = new Date(Date.now() - LOOK_BACK);
      const uids = await client.search({ since, or: [{ to: address }, { cc: address }, { header: { 'delivered-to': address } }] }, { uid: true })
        || await client.search({ since, to: address }, { uid: true });
      if (!uids) throw new Error('The inbox could not be searched.');
      const prefix = `${box.uidValidity}:`;
      const waiting = await unhandled(uids.map(uid => `${prefix}${uid}`));
      for (const uid of waiting.slice(0, PER_ROUND)) {
        const number = uid.slice(prefix.length);
        const message = await client.fetchOne(number, { headers: true, size: true }, { uid: true });
        if (!message || !message.headers) continue;
        await handleEmail({
          uid,
          headers: message.headers,
          size: message.size ?? 0,
          download: async () => {
            const whole = await client.fetchOne(number, { source: true }, { uid: true });
            if (!whole || !whole.source) throw new Error('The email could not be downloaded.');
            return whole.source;
          },
        });
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } finally {
    client.close();
  }
}
