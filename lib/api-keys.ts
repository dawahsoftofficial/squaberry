import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getApp } from './app-registry';
import type { ConnectedApp } from './connected-apps';
import { db } from './db';

// Keys our products' servers use to send customers and payments here (app/api/v1). Each key belongs to one
// product and can only touch that product's records. Only a SHA-256 hash is stored, so a key can be shown
// once, when it's made; a lost one is replaced, not looked up.

type Row<T> = T & RowDataPacket;
export type ApiKey = { id: number; app: string; name: string; hint: string; created_by: string; created_at: Date; last_used_at: Date | null };

const PREFIX = 'sqk_';
const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');

export async function listApiKeys(): Promise<ApiKey[]> {
  const [rows] = await db().query<Row<ApiKey>[]>('SELECT id, app, name, hint, created_by, created_at, last_used_at FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at DESC, id DESC');
  return rows;
}

/** Makes a key and returns it. This is the only time it can be read. */
export async function createApiKey(app: string, name: string, createdBy: string): Promise<string> {
  const key = `${PREFIX}${randomBytes(32).toString('base64url')}`;
  await db().execute('INSERT INTO api_keys (app, name, key_hash, hint, created_by) VALUES (?, ?, ?, ?, ?)', [app, name, hashOf(key), key.slice(-4), createdBy]);
  return key;
}

/** Switches a key off for good. The row stays, as a record of what existed. */
export async function revokeApiKey(id: number): Promise<boolean> {
  const [result] = await db().execute<ResultSetHeader>('UPDATE api_keys SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL', [id]);
  return result.affectedRows === 1;
}

/** The product a request's "Authorization: Bearer …" key belongs to, or null. */
export async function appForRequest(request: Request): Promise<{ keyId: number; app: ConnectedApp } | null> {
  const given = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  if (!given.startsWith(PREFIX) || given.length > 100) return null;
  // Looked up by hash, so how long this takes says nothing about how close a guess was.
  const [rows] = await db().execute<Row<{ id: number; app: string }>[]>('SELECT id, app FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL', [hashOf(given)]);
  const app = rows[0] && (await getApp(rows[0].app));
  if (!app) return null;
  await db().execute('UPDATE api_keys SET last_used_at = UTC_TIMESTAMP() WHERE id = ?', [rows[0].id]);
  return { keyId: rows[0].id, app };
}
