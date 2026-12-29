import 'server-only';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { hasFullAccess, type AdminAccess } from './auth';
import { listTeamUsers } from './data';
import { db } from './db';
import { officeId } from './office';
import { LOOKS } from './office-live/arena/data.mjs';
import { readResult } from './office-live/arena/result.mjs';
import { makeTicket } from './office-live/ticket.mjs';
import { open, seal } from './secret-box';

// Office Arena's lasting parts: all-time scores and looks (arena_scores), and the link that lets people outside
// the team into a match (arena_link). The matches themselves are in the live service (lib/office-live/arena).

type Row<T> = T & RowDataPacket;
export type ArenaScore = { id: number; name: string; kills: number; deaths: number; wins: number; matches: number; best: number };
export type ArenaShare = { token: string; password: string; until: string };
export type ArenaTeamState = { look: string | null; scores: ArenaScore[]; admin: boolean; undo: boolean; share: ArenaShare | null };

const secret = () => process.env.ADMIN_SESSION_SECRET ?? '';
const isLook = (value: unknown): value is string => LOOKS.some(look => look.id === value);

// ---------- Scores ----------
export async function arenaState(access: AdminAccess): Promise<ArenaTeamState> {
  const [[rows], users, share] = await Promise.all([
    db().query<Row<{ user_id: number; look: string | null; kills: number; deaths: number; wins: number; matches: number; best_spree: number; was: string | null }>[]>('SELECT user_id, look, kills, deaths, wins, matches, best_spree, was FROM arena_scores'),
    listTeamUsers(), arenaShare(),
  ]);
  const names = new Map<number, string>([[0, 'Admin'], ...users.map(user => [user.id, user.name] as [number, string])]), admin = hasFullAccess(access);
  const scores = rows.filter(row => row.matches && names.has(row.user_id)).map(row => ({ id: row.user_id, name: names.get(row.user_id)!, kills: row.kills, deaths: row.deaths, wins: row.wins, matches: row.matches, best: row.best_spree }));
  scores.sort((a, b) => b.kills - a.kills || b.wins - a.wins || a.deaths - b.deaths);
  return { look: rows.find(row => row.user_id === officeId(access))?.look ?? null, scores, admin, undo: admin && rows.some(row => row.was), share };
}

export async function saveArenaLook(access: AdminAccess, look: unknown): Promise<void> {
  if (isLook(look)) await db().execute('INSERT INTO arena_scores (user_id, look) VALUES (?, ?) ON DUPLICATE KEY UPDATE look = VALUES(look)', [officeId(access), look]);
}

/** Adds a finished match, once, however many people send it. Only the team's numbers are kept. */
export async function countArenaMatch(text: unknown): Promise<boolean> {
  const result = readResult(text, secret()); if (!result) return false;
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [added] = await connection.execute<ResultSetHeader>('INSERT IGNORE INTO arena_matches (id) VALUES (?)', [result.id]);
    if (added.affectedRows) {
      for (const [id, kills, deaths, best, won] of result.rows) await connection.execute(
        `INSERT INTO arena_scores (user_id, kills, deaths, wins, matches, best_spree) VALUES (?, ?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE kills = kills + VALUES(kills), deaths = deaths + VALUES(deaths), wins = wins + VALUES(wins), matches = matches + 1, best_spree = GREATEST(best_spree, VALUES(best_spree))`,
        [id, kills, deaths, won ? 1 : 0, best]);
      await connection.query('DELETE FROM arena_matches WHERE created_at < NOW() - INTERVAL 7 DAY');
    }
    await connection.commit(); return true;
  } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
}

/** Everyone back to nothing. The numbers are set aside, so `undoArenaReset` can bring them back. */
export async function resetArenaScores(): Promise<void> {
  await db().query(`UPDATE arena_scores SET was = IF(matches, CONCAT_WS(',', kills, deaths, wins, matches, best_spree), NULL), kills = 0, deaths = 0, wins = 0, matches = 0, best_spree = 0 WHERE matches OR was IS NOT NULL`);
}
/** Puts the numbers from before the last reset back, on top of anything played since. */
export async function undoArenaReset(): Promise<void> {
  const part = (n: number) => `CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(was, ',', ${n}), ',', -1) AS UNSIGNED)`;
  await db().query(`UPDATE arena_scores SET kills = kills + ${part(1)}, deaths = deaths + ${part(2)}, wins = wins + ${part(3)}, matches = matches + ${part(4)}, best_spree = GREATEST(best_spree, ${part(5)}), was = NULL WHERE was IS NOT NULL`);
}

// ---------- The link for people outside the team ----------
const LINK_DAYS = 7, PASS_HOURS = 12, TRIES = 20, TRIES_MS = 15 * 60_000;
export const MIN_PASSWORD = 4;

export async function arenaShare(): Promise<ArenaShare | null> {
  const [rows] = await db().query<Row<{ token: string; password: string; until: string }>[]>(`SELECT token, password, DATE_FORMAT(expires_at, '%Y-%m-%dT%H:%i:%sZ') AS until FROM arena_link WHERE id = 1 AND expires_at > UTC_TIMESTAMP()`);
  const password = open(rows[0]?.password); return rows[0] && password !== null ? { token: rows[0].token, password, until: rows[0].until } : null;
}
/** A new link with this password. Any earlier link stops working. */
export async function shareArena(password: unknown): Promise<string | null> {
  const text = String(password ?? '').trim(); if (text.length < MIN_PASSWORD || text.length > 60) return `Use a password of ${MIN_PASSWORD} to 60 characters.`;
  await db().execute(`REPLACE INTO arena_link (id, token, password, expires_at) VALUES (1, ?, ?, UTC_TIMESTAMP() + INTERVAL ${LINK_DAYS} DAY)`, [randomBytes(18).toString('base64url'), seal(text)]);
  return null;
}
export async function stopArenaShare(): Promise<void> { await db().query('DELETE FROM arena_link'); }

const same = (a: string, b: string) => { const mac = (text: string) => createHmac('sha256', secret()).update(`arena-compare:${text}`).digest(); return timingSafeEqual(mac(a), mac(b)); };
const signPass = (payload: string, token: string) => createHmac('sha256', secret()).update(`arena-guest:${token}:${payload}`).digest('base64url');
const tries = new Map<string, number[]>(); // wrong passwords for each link, in memory

export type GuestEntry = { me: { id: number; name: string }; pass: string; ticket: string } | { error: string; gone?: boolean };
/** Lets a guest in with the password, or back in with the pass they were given (12 hours, and only while the link is open). */
export async function enterAsGuest(token: string, given: { name?: unknown; password?: unknown; pass?: unknown }): Promise<GuestEntry> {
  const share = await arenaShare(); if (!share || !same(share.token, token)) return { error: 'This link isn’t open any more. Ask for a new one.', gone: true };
  let payload = '', me: { id: number; name: string } | null = null;
  if (typeof given.pass === 'string' && given.pass.length < 600) {
    const [body, signature] = given.pass.split('.');
    if (body && signature && same(signature, signPass(body, token))) { const read = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { id: number; name: string; exp: number }; if (read.exp > Date.now()) { payload = body; me = { id: read.id, name: read.name }; } }
    if (!me) return { error: 'Enter the password again.' };
  } else {
    const name = String(given.name ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20); if (!name) return { error: 'Enter your name.' };
    const now = Date.now(), wrong = (tries.get(token) ?? []).filter(time => time > now - TRIES_MS); if (wrong.length >= TRIES) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
    if (!same(String(given.password ?? '').trim(), share.password)) { tries.clear(); tries.set(token, [...wrong, now]); return { error: 'That isn’t the password.' }; }
    // Guests have negative ids, so they can never be taken for someone on the team.
    me = { id: -randomInt(1, 2 ** 31 - 1), name: `${name} (guest)` }; payload = Buffer.from(JSON.stringify({ ...me, exp: now + PASS_HOURS * 3_600_000 })).toString('base64url');
  }
  return { me, pass: `${payload}.${signPass(payload, token)}`, ticket: makeTicket({ ...me, guest: true }, secret()) };
}
