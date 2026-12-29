import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import type { AdminAccess } from './auth';
import { getTeamUserAuth } from './data';
import { db } from './db';
import { roleCanOpen } from './team-roles';

// Keys for connecting Claude to the drive: one per person, shown once and stored only as a hash. A key
// follows its owner's login, so it stops when the login is switched off or its role can't open the drive.
// user_id 0 is the site admin, as for speak links.

export const keyOwner = (access: AdminAccess) => (access.kind === 'admin' ? 0 : access.id);
const hash = (key: string) => createHash('sha256').update(key).digest('hex');

/** Makes a new key, replacing any old one, which stops working at once. */
export async function newDriveKey(userId: number): Promise<string> {
  const key = `sqd_${randomBytes(32).toString('base64url')}`;
  await db().execute('REPLACE INTO drive_keys (user_id, key_hash) VALUES (?, ?)', [userId, hash(key)]);
  return key;
}

export async function removeDriveKey(userId: number): Promise<void> {
  await db().execute('DELETE FROM drive_keys WHERE user_id = ?', [userId]);
}

/** Whose key this is, or null if it has been replaced or removed, or its owner can't open the drive any more. */
export async function driveKeyUser(key: string): Promise<number | null> {
  if (!/^sqd_[\w-]{43}$/.test(key)) return null;
  const [rows] = await db().execute<RowDataPacket[]>('SELECT user_id FROM drive_keys WHERE key_hash = ?', [hash(key)]);
  if (!rows[0]) return null;
  const id = Number(rows[0].user_id);
  if (id !== 0) {
    const user = await getTeamUserAuth(id);
    if (!user?.active || !roleCanOpen(user.role, 'drive')) return null;
  }
  await db().execute('UPDATE drive_keys SET last_used_at = CURRENT_TIMESTAMP WHERE user_id = ?', [id]);
  return id;
}

export type DriveKey = { userId: number; name: string; createdAt: string; lastUsedAt: string | null };

export async function listDriveKeys(userId?: number): Promise<DriveKey[]> {
  const [rows] = await db().execute<RowDataPacket[]>(
    `SELECT k.user_id, IF(k.user_id = 0, 'Admin', COALESCE(u.name, 'Deleted login')) AS name, k.created_at, k.last_used_at
     FROM drive_keys k LEFT JOIN team_users u ON u.id = k.user_id ${userId === undefined ? '' : 'WHERE k.user_id = ?'} ORDER BY name`,
    userId === undefined ? [] : [userId],
  );
  return rows.map(row => ({ userId: row.user_id, name: row.name, createdAt: new Date(row.created_at).toISOString(), lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null }));
}

export async function logClaudeRead(userId: number, projectName: string, item: string): Promise<void> {
  await db().execute('INSERT INTO drive_claude_log (user_id, project_name, item) VALUES (?, ?, ?)', [userId, projectName.slice(0, 80), item.slice(0, 255)]);
}

export type ClaudeRead = { id: number; name: string; project: string; item: string; at: string };

/** What Claude opened lately, newest first: one person's, or everyone's. */
export async function listClaudeReads(userId?: number): Promise<ClaudeRead[]> {
  const [rows] = await db().execute<RowDataPacket[]>(
    `SELECT l.id, IF(l.user_id = 0, 'Admin', COALESCE(u.name, 'Deleted login')) AS name, l.project_name, l.item, l.created_at
     FROM drive_claude_log l LEFT JOIN team_users u ON u.id = l.user_id ${userId === undefined ? '' : 'WHERE l.user_id = ?'} ORDER BY l.id DESC LIMIT 30`,
    userId === undefined ? [] : [userId],
  );
  return rows.map(row => ({ id: row.id, name: row.name, project: row.project_name, item: row.item, at: new Date(row.created_at).toISOString() }));
}
