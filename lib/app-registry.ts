import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { cache } from 'react';
import { builtInApps, OTHER_PRODUCT, type ConnectedApp } from './connected-apps';
import { db } from './db';

// Every product that can have an API key: our own two, then the ones added on the API keys page.

/** All products, ours first (looked up once per request). If the added ones can't be read, ours still work. */
export const listApps = cache(async (): Promise<ConnectedApp[]> => {
  try {
    const [rows] = await db().query<RowDataPacket[]>('SELECT slug, name, url FROM connected_products ORDER BY name');
    return [...builtInApps, ...rows.map(row => ({ slug: String(row.slug), name: String(row.name), url: String(row.url ?? ''), customers: 'Customers', builtIn: false }))];
  } catch (error) {
    console.error('Added products could not be loaded:', error instanceof Error ? error.message : error);
    return builtInApps;
  }
});

export const getApp = async (slug: string): Promise<ConnectedApp | undefined> => (await listApps()).find(app => app.slug === slug);

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Adds a product. Null if one already has that name. */
export async function addApp(name: string, url: string, createdBy: string): Promise<ConnectedApp | null> {
  const apps = await listApps();
  if (apps.some(app => sameName(app.name, name))) return null;
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34).replace(/-+$/, '') || 'product';
  let slug = base;
  for (let n = 2; slug === OTHER_PRODUCT || apps.some(app => app.slug === slug); n += 1) slug = `${base}-${n}`;
  const [result] = await db().execute<ResultSetHeader>('INSERT IGNORE INTO connected_products (slug, name, url, created_by) VALUES (?, ?, ?, ?)', [slug, name, url || null, createdBy]);
  return result.affectedRows ? { slug, name, url, customers: 'Customers', builtIn: false } : null;
}

/** Changes an added product's name and website. Its slug, and so its keys and customers, stay. */
export async function updateApp(slug: string, name: string, url: string): Promise<boolean> {
  if ((await listApps()).some(app => app.slug !== slug && sameName(app.name, name))) return false;
  await db().execute('UPDATE connected_products SET name = ?, url = ? WHERE slug = ?', [name, url || null, slug]);
  return true;
}

/** Removes an added product: its keys stop working, and the customers it reported go too. */
export async function removeApp(slug: string): Promise<void> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [found] = await connection.execute<ResultSetHeader>('DELETE FROM connected_products WHERE slug = ?', [slug]);
    if (found.affectedRows) {
      await connection.execute('UPDATE api_keys SET revoked_at = UTC_TIMESTAMP() WHERE app = ? AND revoked_at IS NULL', [slug]);
      await connection.execute('DELETE FROM product_accounts WHERE app = ?', [slug]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
