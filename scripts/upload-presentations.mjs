// Uploads the private presentations in presentations/<slug>/ (gitignored, because the repository is
// public) to the presentation_files table, which /admin/presentations serves after a sign-in.
// Usage: npm run presentations:upload            (every deck folder)
//        npm run presentations:upload -- amanah-ai (one deck)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const allowed = new Set(['.html', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.woff2', '.pdf']);
const root = path.join(process.cwd(), 'presentations');

const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

function walk(folder, prefix = '') {
  return readdirSync(folder).flatMap(name => {
    if (name.startsWith('.')) return [];
    const full = path.join(folder, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) return walk(full, rel);
    return allowed.has(path.extname(name).toLowerCase()) ? [{ full, rel }] : [];
  });
}

const slugs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(root).filter(name => statSync(path.join(root, name)).isDirectory());

const caPath = process.env.DB_CA_CERT_PATH;
const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: caPath ? { ca: readFileSync(caPath, 'utf8') } : { rejectUnauthorized: false },
  connectTimeout: 15000,
});

for (const slug of slugs) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`Bad deck folder name: ${slug}`);
  const files = walk(path.join(root, slug));
  if (!files.some(file => file.rel === 'index.html')) throw new Error(`presentations/${slug} has no index.html`);
  for (const file of files) {
    await connection.execute(
      'INSERT INTO presentation_files (slug, path, content) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE content = VALUES(content)',
      [slug, file.rel, readFileSync(file.full)],
    );
  }
  const [rows] = await connection.query('SELECT path FROM presentation_files WHERE slug = ?', [slug]);
  const keep = new Set(files.map(file => file.rel));
  for (const row of rows) {
    if (!keep.has(row.path)) await connection.execute('DELETE FROM presentation_files WHERE slug = ? AND path = ?', [slug, row.path]);
  }
  console.log(`Uploaded ${files.length} files for ${slug}.`);
}
await connection.end();
