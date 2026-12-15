// Adds a team login from the command line (the admin page /admin/users does the same).
// Prints the generated password once; only its scrypt hash is stored.
// Usage: npm run team:add -- "Name" name@example.com [presentations|business_developer|hr_finance|administrator]
// (The admin's Users page sends an email invite instead, so people choose their own password.)
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { generatePassword, hashPassword } from '../lib/password-hash.mjs';

const [name, rawEmail, role = 'presentations'] = process.argv.slice(2);
const email = String(rawEmail ?? '').trim().toLowerCase();
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['presentations', 'business_developer', 'hr_finance', 'administrator'].includes(role)) {
  console.error('Usage: npm run team:add -- "Name" name@example.com [presentations|business_developer|hr_finance|administrator]');
  process.exit(1);
}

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
const [existing] = await connection.query('SELECT id FROM team_users WHERE email = ?', [email]);
if (existing.length) {
  console.error(`A login for ${email} already exists. Use "New password" on /admin/users instead.`);
  process.exit(1);
}
const password = generatePassword();
await connection.execute('INSERT INTO team_users (name, email, role, password_hash) VALUES (?, ?, ?, ?)', [name.trim(), email, role, hashPassword(password)]);
await connection.end();
console.log(`Added ${name} <${email}> (${role}).`);
console.log(`Password (shown once): ${password}`);
