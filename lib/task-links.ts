import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { canOpen, type AdminAccess } from './auth';
import { getTeamUser, getTeamUserAuth } from './data';
import { db } from './db';

// The two kinds of link that work without signing in. Whoever holds one can use it, so each carries 128
// random bits, opens one narrow thing, and can be replaced:
// - client links, /project/<token>: one project's board, to view or to add to (task_projects.share_*).
// - speak links, /speak/<token>: add tasks by voice, as the team member the link belongs to.

export const newLinkToken = () => randomBytes(16).toString('base64url');
export const looksLikeToken = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{22}$/.test(value);

// Changes through links are capped per link, in memory like the site's other limits.
const HOUR = 60 * 60 * 1000;
const recent = new Map<string, number[]>();
export function linkBusy(key: string, limit: number): boolean {
  const now = Date.now();
  for (const [name, stamps] of recent) if ((stamps.at(-1) ?? 0) < now - HOUR) recent.delete(name);
  const stamps = (recent.get(key) ?? []).filter(time => time > now - HOUR);
  if (stamps.length >= limit) return true;
  recent.set(key, [...stamps, now]);
  return false;
}

// --- Speak links -----------------------------------------------------------------------------------

const ownerId = (access: AdminAccess) => (access.kind === 'admin' ? 0 : access.id);

/** The signed-in person's speak link, made the first time it's asked for. */
export async function speakToken(access: AdminAccess): Promise<string> {
  const id = ownerId(access);
  await db().execute<ResultSetHeader>('INSERT IGNORE INTO task_speak_links (user_id, token) VALUES (?, ?)', [id, newLinkToken()]);
  const [rows] = await db().execute<RowDataPacket[]>('SELECT token FROM task_speak_links WHERE user_id = ?', [id]);
  return rows[0].token as string;
}

export async function replaceSpeakToken(access: AdminAccess): Promise<string> {
  const token = newLinkToken();
  await db().execute('REPLACE INTO task_speak_links (user_id, token) VALUES (?, ?)', [ownerId(access), token]);
  return token;
}

/** Whose speak link this is, or null if it's been replaced, or its owner can no longer open Tasks. */
export async function speakLinkOwner(token: string): Promise<string | null> {
  if (!looksLikeToken(token)) return null;
  const [rows] = await db().execute<RowDataPacket[]>('SELECT user_id FROM task_speak_links WHERE token = ?', [token]);
  if (!rows[0]) return null;
  const id = Number(rows[0].user_id);
  if (id === 0) return 'Admin';
  const user = await getTeamUserAuth(id);
  if (!user?.active || !canOpen({ kind: 'team', id, role: user.role }, 'tasks')) return null;
  return (await getTeamUser(id))?.name ?? null;
}

export async function recordSpeakUse(token: string): Promise<void> {
  await db().execute('UPDATE task_speak_links SET last_used_at = CURRENT_TIMESTAMP WHERE token = ?', [token]);
}

// A speak link may correct or undo the tasks it has just added, but nothing else on the boards. Each
// added task comes back with a signed key that proves it, good for a day.
const DAY = 24 * HOUR;
function signature(token: string, taskId: number, expires: number): string {
  const secret = process.env.ADMIN_SESSION_SECRET ?? '';
  if (secret.length < 32) throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  return createHmac('sha256', secret).update(`spoken-task:${token}:${taskId}:${expires}`).digest('base64url');
}

export function spokenTaskKey(token: string, taskId: number): string {
  const expires = Date.now() + DAY;
  return `${expires}.${signature(token, taskId, expires)}`;
}

export function spokenTaskKeyValid(token: string, taskId: number, key: unknown): boolean {
  const [expires, signed] = String(key ?? '').split('.');
  if (!signed || !(Number(expires) > Date.now())) return false;
  const given = Buffer.from(signed);
  const expected = Buffer.from(signature(token, taskId, Number(expires)));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
