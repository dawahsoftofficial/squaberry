import 'server-only';
import { createHash } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { isAdminEmail } from './auth';
import { getTeamUserLogin, listTeamUsers } from './data';
import { db } from './db';
import { secretLine } from './drive-rules';
import { cleanFileName, fileProblem, fingerprint, storeFile } from './drive-upload';
import { fromAddress, header, isAutomatic, isTo, readEmail, readHeaders, senderProblem, type ReadEmail } from './email-read';
import { sendAddedNote } from './mail';
import { products } from './products';
import { spacesConfigured } from './spaces';
import { draftEmailTasks, type EmailTask } from './task-ai';
import { roleCanOpen } from './team-roles';
import { addTaskAttachment, addTaskComment, createTask, ensureColumns, inboxProjectId, listTaskColumns, listTaskProjects } from './tasks';

// Emails a team member forwards to TASKS_EMAIL become tasks. lib/email-watch.ts finds them in the mailbox;
// this decides whether to believe the sender, has Claude write the tasks up, adds them and their files, and
// tells the forwarder. Anything from someone else is ignored without an answer. Accepted emails are never
// lost: if Claude or the reading of it fails, the email itself becomes one task on "No project".

const SITE_URL = 'https://squaberry.co.uk';
const HOURLY_LIMIT = 40; // per person; the rest wait for the next hour
const MAX_ATTEMPTS = 6;
const MAX_FILES = 20;
const MAX_BODY = 30_000;
/** Bigger emails aren't downloaded (Zoho's own limit is about this). */
export const MAX_EMAIL_BYTES = 45 * 1024 * 1024;

/** The address to forward to, or null while the feature is switched off. */
export function tasksEmail(): string | null {
  const address = (process.env.TASKS_EMAIL ?? '').trim().toLowerCase();
  const { user, password } = mailbox();
  // The team's own inbox gets ordinary mail, so it can't double as the address for tasks.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || !user || !password || address === (process.env.MAIL_TO ?? '').trim().toLowerCase()) return null;
  return address;
}

/** The mailbox the address delivers to: the site's own (SMTP_*) unless IMAP_* says otherwise. */
export function mailbox() {
  const get = (name: string) => (process.env[name] ?? '').trim();
  const own = Boolean(get('IMAP_USER'));
  return { host: get('IMAP_HOST') || 'imappro.zoho.com', port: Number(get('IMAP_PORT') || 993), user: own ? get('IMAP_USER') : get('SMTP_USER'), password: own ? process.env.IMAP_PASSWORD ?? '' : process.env.SMTP_PASSWORD ?? '' };
}

export type FoundEmail = {
  /** Where it is in the mailbox ("<uidvalidity>:<uid>"). */
  uid: string;
  headers: Buffer;
  size: number;
  /** Downloads the whole message; only called once the sender is believed. */
  download: () => Promise<Buffer>;
};

type Forwarder = { id: number; name: string; email: string };
type Row = RowDataPacket & { id: number; state: string; attempts: number };

const logged = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Free to work on: new, rested after a failure (the wait doubles each time), or left behind by a restart.
const READY = `((state = 'waiting' AND (tried_at IS NULL OR tried_at < CURRENT_TIMESTAMP - INTERVAL POW(2, attempts) MINUTE))
  OR (state = 'working' AND tried_at < CURRENT_TIMESTAMP - INTERVAL 15 MINUTE))`;

/** Which of these messages can be worked on now. */
export async function unhandled(uids: string[]): Promise<string[]> {
  if (!uids.length) return [];
  const [rows] = await db().query<RowDataPacket[]>(`SELECT mail_uid FROM task_emails WHERE mail_uid IN (?) AND NOT ${READY}`, [uids]);
  const settled = new Set(rows.map(row => row.mail_uid as string));
  return uids.filter(uid => !settled.has(uid));
}

/** Takes a message, so nothing else works on it. Null when it isn't free. */
async function claim(uid: string): Promise<Row | null> {
  await db().execute('INSERT IGNORE INTO task_emails (mail_uid) VALUES (?)', [uid]);
  const [taken] = await db().execute<ResultSetHeader>(
    `UPDATE task_emails SET state = 'working', attempts = attempts + 1, tried_at = CURRENT_TIMESTAMP WHERE mail_uid = ? AND ${READY}`,
    [uid],
  );
  if (!taken.affectedRows) return null;
  const [rows] = await db().execute<Row[]>('SELECT id, state, attempts FROM task_emails WHERE mail_uid = ?', [uid]);
  return rows[0] ?? null;
}

const finish = (id: number, state: 'added' | 'ignored' | 'failed' | 'waiting', reason: string | null = null) =>
  db().execute('UPDATE task_emails SET state = ?, reason = ? WHERE id = ?', [state, reason?.slice(0, 200) ?? null, id]);

/** The site admin, or an active team login whose role opens Tasks. */
async function forwarderFor(address: string): Promise<Forwarder | null> {
  if (isAdminEmail(address)) return { id: 0, name: 'Admin', email: address };
  const user = await getTeamUserLogin(address);
  return user?.active && user.signed_up_at && roleCanOpen(user.role, 'tasks') ? { id: user.id, name: user.name, email: user.email } : null;
}

export async function handleEmail(found: FoundEmail): Promise<void> {
  const address = tasksEmail();
  if (!address) return;
  const row = await claim(found.uid);
  if (!row) return;
  try {
    const headers = readHeaders(found.headers);
    const ignore = async (reason: string, worthSaying = true) => {
      // Never the sender, the subject or the text: it may have nothing to do with us.
      console.info(`Tasks by email: ignored message ${row.id}. ${reason}`);
      await finish(row.id, 'ignored', worthSaying ? reason : null);
    };
    if (!isTo(headers, address)) return await ignore('It wasn’t sent to the tasks address.', false);
    if (isAutomatic(headers)) return await ignore('It’s an automatic message.');
    const from = fromAddress(headers);
    const forwarder = from ? await forwarderFor(from) : null;
    if (!from || !forwarder) return await ignore('It’s not from a team login that can open Tasks.');
    const problem = senderProblem(headers, from);
    if (problem) return await ignore(problem);

    // The same email can reach the mailbox twice (two addresses, or a mail server trying again).
    const messageId = header(headers, 'message-id').slice(0, 500);
    const messageKey = createHash('sha256').update(messageId ? `${from}\n${messageId}` : found.headers).digest('hex');
    const [same] = await db().execute<RowDataPacket[]>('SELECT id FROM task_emails WHERE message_key = ? AND id <> ?', [messageKey, row.id]);
    if (same[0]) return await ignore('It’s a second copy of an email that’s already here.', false);

    const [recent] = await db().execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM task_emails WHERE user_id = ? AND state = 'added' AND tried_at > CURRENT_TIMESTAMP - INTERVAL 1 HOUR", [forwarder.id]);
    if (Number(recent[0].n) >= HOURLY_LIMIT) {
      await db().execute("UPDATE task_emails SET state = 'waiting', attempts = LEAST(attempts - 1, 4) WHERE id = ?", [row.id]);
      return;
    }
    await db().execute('UPDATE task_emails SET message_key = ?, user_id = ? WHERE id = ?', [messageKey, forwarder.id, row.id]);
    await addEmail(row.id, forwarder, messageId, headers, found, row.attempts >= MAX_ATTEMPTS);
    await finish(row.id, 'added');
  } catch (error) {
    const last = row.attempts >= MAX_ATTEMPTS;
    console.error(`Tasks by email: message ${row.id} ${last ? 'was given up on' : 'will be tried again'}:`, logged(error));
    await finish(row.id, last ? 'failed' : 'waiting', last ? 'It couldn’t be added after several tries. It’s still in the mailbox.' : 'It couldn’t be added yet. It will be tried again.').catch(() => {});
  }
}

/** Takes out lines that look like a password or key, so they reach neither Claude nor a board. */
function withoutSecrets(text: string): string {
  const lines = text.split('\n');
  for (let guard = 0; guard < 50; guard++) {
    const line = secretLine(lines.join('\n'));
    if (!line) break;
    lines[line - 1] = '[Left out: it looks like a password or key. See the original email.]';
  }
  return lines.join('\n');
}

const cut = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

/** The email itself as one task on "No project". */
function plainTask(email: ReadEmail): EmailTask {
  const subject = email.subject.replace(/^((re|fwd?|fw)\s*:\s*)+/i, '').trim();
  return { title: cut(withoutSecrets(subject) || 'Forwarded email with no subject', 200), notes: withoutSecrets(cut([email.note, email.body].filter(Boolean).join('\n\n'), 4000)), projectId: null, assignee: '', due: '', files: email.files.map((_, index) => index) };
}

async function addEmail(id: number, forwarder: Forwarder, messageId: string, headers: ReturnType<typeof readHeaders>, found: FoundEmail, lastTry: boolean): Promise<void> {
  const [before] = await db().execute<RowDataPacket[]>('SELECT id FROM tasks WHERE email_id = ? LIMIT 1', [id]);
  if (before[0]) {
    // The site stopped halfway through (a deploy, say). Adding it again would make everything twice.
    await addTaskComment(before[0].id as number, forwarder.name, 'The site restarted while this email was being added. Check the original for other tasks or files.');
    return;
  }

  const remarks: string[] = [];
  const tooBig = found.size > MAX_EMAIL_BYTES;
  // A download that failed is worth another go; an email that can't be read isn't.
  const raw = tooBig ? null : await found.download().catch(error => { if (lastTry) return null; throw error; });
  let email: ReadEmail;
  try {
    if (!raw) throw new Error(tooBig ? 'too big' : 'could not be downloaded');
    email = await readEmail(raw);
  } catch (error) {
    console.error(`Tasks by email: message ${id} could not be read:`, logged(error));
    remarks.push(tooBig ? 'It’s too big to read, so only its subject was added.' : 'It couldn’t be read, so only its subject was added.');
    email = { subject: header(headers, 'subject').slice(0, 300), note: '', body: 'Open the original email for the details.', originalFrom: '', files: [], smallPictures: 0 };
  }

  // Files first: which are taken doesn't depend on the tasks.
  const skipped: string[] = [];
  const files: { name: string; contents: Buffer; sha256: string }[] = [];
  for (const file of email.files) {
    const name = cleanFileName(file.name);
    const sha256 = fingerprint(file.contents);
    if (files.some(item => item.sha256 === sha256)) continue;
    const problem = !spacesConfigured() ? 'File storage isn’t set up.' : files.length >= MAX_FILES ? `Only the first ${MAX_FILES} files are taken.` : fileProblem(name, file.contents);
    if (problem) skipped.push(`${name}: ${problem}`);
    else files.push({ name, contents: file.contents, sha256 });
  }

  const [projects, users, inbox] = await Promise.all([listTaskProjects(), listTeamUsers(), inboxProjectId()]);
  let drafts: EmailTask[] = [];
  if (!remarks.length) {
    const long = email.body.length > MAX_BODY;
    try {
      drafts = await draftEmailTasks(
        { subject: withoutSecrets(email.subject), note: withoutSecrets(email.note.slice(0, 5000)), body: withoutSecrets(email.body.slice(0, MAX_BODY)) + (long ? '\n[The rest was cut off]' : ''), files: files.map(file => file.name) },
        { projects: projects.filter(project => !project.is_inbox), people: [...new Set(['Admin', ...users.filter(user => user.active).map(user => user.name)])], names: products.map(product => product.name), forwarder: forwarder.name },
      );
      if (long) remarks.push('It’s a long one, so only the first part was read.');
    } catch (error) {
      console.error(`Tasks by email: message ${id} could not be written up:`, logged(error));
      remarks.push('The AI couldn’t be reached, so it was added as it is.');
    }
  }
  if (!drafts.length) drafts = [{ ...plainTask(email), files: files.map((_, index) => index) }];

  const added: { id: number; draft: EmailTask; projectId: number }[] = [];
  // New cards go to the top of a column, so adding them last to first keeps their order.
  for (const draft of [...drafts].reverse()) {
    const projectId = draft.projectId ?? inbox;
    await ensureColumns(projectId);
    const columns = await listTaskColumns(projectId);
    const column = columns.find(item => !item.is_done) ?? columns[0];
    const taskId = column && await createTask({ columnId: column.id, title: withoutSecrets(draft.title), notes: withoutSecrets(draft.notes) || null, assignee: draft.assignee || null, dueDate: draft.due || null, createdBy: forwarder.name, emailId: id });
    if (taskId) added.unshift({ id: taskId, draft, projectId });
  }
  if (!added.length) throw new Error('no board to add it to');

  // The tasks are in, so from here a failure is noted instead of starting again.
  for (const task of added) {
    for (const index of task.draft.files) {
      const file = files[index];
      if (!file) continue;
      try {
        const stored = await storeFile(`tasks/${task.id}`, file.name, file.contents);
        await addTaskAttachment({ taskId: task.id, name: file.name, objectKey: stored.key, mime: stored.mime, size: stored.size, sha256: file.sha256, uploadedBy: forwarder.name });
      } catch (error) {
        console.error(`Tasks by email: a file of message ${id} could not be stored:`, logged(error));
        skipped.push(`${file.name}: It couldn’t be stored. Add it by hand.`);
      }
    }
  }

  // A comment, because clients can read a shared board's descriptions but not the team's comments.
  const source = [
    `Added from an email ${forwarder.name} forwarded.`,
    ...(email.subject ? [`Subject: ${email.subject}`] : []),
    ...(email.originalFrom ? [`From: ${email.originalFrom}`] : []),
    ...remarks,
    ...(skipped.length ? ['', 'Not attached:', ...skipped.map(line => `- ${line}`)] : []),
  ].join('\n');
  for (const task of added) await addTaskComment(task.id, forwarder.name, withoutSecrets(source).slice(0, 4000)).catch(error => console.error('Tasks by email: comment not added:', logged(error)));

  const names = new Map(projects.map(project => [project.id, project.name]));
  const day = (due: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(due));
  await sendAddedNote({
    to: { name: forwarder.name, email: forwarder.email },
    subject: email.subject,
    messageId,
    remark: remarks.join(' '),
    skipped,
    tasks: added.map(({ id: taskId, draft, projectId }) => ({
      title: withoutSecrets(draft.title),
      board: projectId === inbox ? (remarks.length ? 'No project' : 'No project (it wasn’t clear which)') : names.get(projectId) ?? 'Tasks',
      detail: [draft.assignee && `for ${draft.assignee}`, draft.due && `due ${day(draft.due)}`].filter(Boolean).join(', '),
      url: `${SITE_URL}/admin/tasks?project=${projectId}&task=${taskId}`,
    })),
  });
}

/** A row is only needed while its message is still looked for (a week), so old ignored ones go. */
export async function clearOldEmails(): Promise<void> {
  await db().execute("DELETE FROM task_emails WHERE state = 'ignored' AND created_at < CURRENT_TIMESTAMP - INTERVAL 60 DAY");
}

/** For the site admin and Administrators: what wasn't added in the last week, newest first. */
export async function emailTroubles(): Promise<{ count: number; reason: string } | null> {
  const [rows] = await db().query<RowDataPacket[]>("SELECT COUNT(*) OVER () AS n, reason FROM task_emails WHERE state IN ('ignored', 'failed', 'waiting') AND reason IS NOT NULL AND created_at > CURRENT_TIMESTAMP - INTERVAL 7 DAY ORDER BY id DESC LIMIT 1");
  return rows[0] ? { count: Number(rows[0].n), reason: String(rows[0].reason ?? '') } : null;
}
