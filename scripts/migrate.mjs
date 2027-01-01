// Applies db/schema.sql to the database configured in the environment (.env.local or .env).
// Usage: npm run db:migrate
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';

const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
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
  multipleStatements: true,
  connectTimeout: 15000,
});

const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
await connection.query(schema);

// CREATE TABLE IF NOT EXISTS leaves existing tables alone, so columns added since a table was
// first created are added here (MySQL 8 has no ADD COLUMN IF NOT EXISTS).
const addedColumns = {
  enquiries: [
    ['product', 'VARCHAR(60) NULL AFTER source_page'],
    ['phone', 'VARCHAR(40) NULL AFTER product'],
    // Product onboarding pipeline (admin Queries). All nullable, so older code keeps working.
    ['stage', "ENUM('unread', 'contacted', 'meeting_booked', 'in_progress', 'payment_done', 'completed', 'cancelled') NULL AFTER status"],
    ['referrer', 'VARCHAR(60) NULL AFTER stage'],
    ['answers', 'TEXT NULL AFTER referrer'],
    ['demo_product', 'VARCHAR(60) NULL AFTER answers'],
    ['demo_sent_at', 'DATETIME NULL AFTER demo_product'],
    ['meeting_at', 'DATETIME NULL AFTER demo_sent_at'],
    ['meeting_notes', 'TEXT NULL AFTER meeting_at'],
    ['cancel_reason', 'VARCHAR(300) NULL AFTER meeting_notes'],
    ['payment_plan_id', 'INT UNSIGNED NULL AFTER cancel_reason'],
    ['payment_amount_pence', 'INT UNSIGNED NULL AFTER payment_plan_id'],
    ['payment_link_url', 'VARCHAR(500) NULL AFTER payment_amount_pence'],
    ['payment_link_sent_at', 'DATETIME NULL AFTER payment_link_url'],
    ['client_id', 'INT UNSIGNED NULL AFTER payment_link_sent_at'],
    ['stage_changed_at', 'DATETIME NULL AFTER client_id'],
  ],
  team_users: [
    ['invite_token_hash', 'CHAR(64) NULL AFTER active'],
    ['invite_expires_at', 'DATETIME NULL AFTER invite_token_hash'],
    ['signed_up_at', 'TIMESTAMP NULL AFTER invite_expires_at'],
  ],
  tasks: [
    ['column_id', 'INT UNSIGNED NULL AFTER status'],
    ['parent_id', 'INT UNSIGNED NULL AFTER completed_at'],
    ['email_id', 'INT UNSIGNED NULL AFTER parent_id'],
    ['start_date', 'DATE NULL AFTER assignee'],
    ['minutes', 'INT UNSIGNED NULL AFTER email_id'],
    ['minutes_estimated', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER minutes'],
    ['import_key', 'VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER minutes_estimated'],
  ],
  task_projects: [
    ['is_inbox', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER sort_order'],
    ['share_mode', "ENUM('private', 'view', 'edit') NOT NULL DEFAULT 'private' AFTER is_inbox"],
    ['share_token', 'VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER share_mode'],
    ['owner', 'VARCHAR(80) NULL AFTER share_token'],
    ['import_token', 'VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER owner'],
    ['import_used_at', 'DATETIME NULL AFTER import_token'],
    ['hourly_rate', 'INT UNSIGNED NULL AFTER import_used_at'],
    ['rate_currency', "CHAR(3) NOT NULL DEFAULT 'GBP' AFTER hourly_rate"],
  ],
  task_comments: [
    ['for_client', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER body'],
  ],
  task_attachments: [
    ['sha256', 'CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER created_at'],
    ['hidden_from_claude', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER sha256'],
  ],
  portfolio_items: [
    ['slug', 'VARCHAR(140) NULL AFTER image_url'],
    ['intro', 'VARCHAR(600) NULL AFTER slug'],
    ['scope', 'VARCHAR(600) NULL AFTER intro'],
    ['overview', 'TEXT NULL AFTER scope'],
    ['challenge', 'TEXT NULL AFTER overview'],
    ['solution', 'TEXT NULL AFTER challenge'],
    ['results', 'TEXT NULL AFTER solution'],
    ['gallery', 'TEXT NULL AFTER results'],
    ['quote', 'TEXT NULL AFTER gallery'],
    ['quote_name', 'VARCHAR(120) NULL AFTER quote'],
    ['quote_role', 'VARCHAR(120) NULL AFTER quote_name'],
  ],
};
for (const [table, columns] of Object.entries(addedColumns)) {
  const [existing] = await connection.query(
    'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  const have = new Set(existing.map(row => row.name));
  for (const [name, definition] of columns) {
    if (have.has(name)) continue;
    await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
    console.log(`Added ${table}.${name}`);
  }
}
// Child tasks go when the task above them is deleted.
const [parentKey] = await connection.query(
  "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND CONSTRAINT_NAME = 'fk_tasks_parent'",
);
if (!parentKey.length) {
  await connection.query('ALTER TABLE tasks ADD CONSTRAINT fk_tasks_parent FOREIGN KEY (parent_id) REFERENCES tasks (id) ON DELETE CASCADE');
  console.log('Added fk_tasks_parent');
}
// Team roles added after team_users was created: widen the ENUM (existing values keep their meaning).
const [roleColumn] = await connection.query(
  "SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'team_users' AND COLUMN_NAME = 'role'",
);
if (roleColumn[0] && !String(roleColumn[0].type).includes('hr_finance')) {
  await connection.query("ALTER TABLE team_users MODIFY role ENUM('presentations', 'business_developer', 'administrator', 'hr_finance') NOT NULL DEFAULT 'presentations'");
  console.log('Added team roles: business_developer, administrator, hr_finance');
}

// Logins made with a password (before email sign-up, or by npm run team:add) count as signed up.
const [signedUp] = await connection.query('UPDATE team_users SET signed_up_at = created_at WHERE signed_up_at IS NULL AND invite_token_hash IS NULL');
if (signedUp.affectedRows) console.log(`Marked ${signedUp.affectedRows} existing team logins as signed up`);

const [indexes] = await connection.query("SHOW INDEX FROM portfolio_items WHERE Key_name = 'uniq_portfolio_slug'");
if (!indexes.length) {
  await connection.query('ALTER TABLE portfolio_items ADD UNIQUE KEY uniq_portfolio_slug (slug)');
  console.log('Added unique index on portfolio_items.slug');
}
const [stageIndex] = await connection.query("SHOW INDEX FROM enquiries WHERE Key_name = 'idx_enquiries_stage'");
if (!stageIndex.length) {
  await connection.query('ALTER TABLE enquiries ADD KEY idx_enquiries_stage (stage, created_at)');
  console.log('Added index on enquiries.stage');
}

// Client links are looked up by their token, and tasks without a project live on one "No project" board.
const [shareIndex] = await connection.query("SHOW INDEX FROM task_projects WHERE Key_name = 'uniq_task_projects_share'");
if (!shareIndex.length) await connection.query('ALTER TABLE task_projects ADD UNIQUE KEY uniq_task_projects_share (share_token)');
// Import links are looked up by their token too, and the same task sent twice stays one task.
const [importIndex] = await connection.query("SHOW INDEX FROM task_projects WHERE Key_name = 'uniq_task_projects_import'");
if (!importIndex.length) await connection.query('ALTER TABLE task_projects ADD UNIQUE KEY uniq_task_projects_import (import_token)');
const [importedIndex] = await connection.query("SHOW INDEX FROM tasks WHERE Key_name = 'uniq_tasks_import'");
if (!importedIndex.length) await connection.query('ALTER TABLE tasks ADD UNIQUE KEY uniq_tasks_import (import_key)');
const [inbox] = await connection.query(
  "INSERT INTO task_projects (name, colour, sort_order, is_inbox) SELECT 'No project', '#ffd28a', 0, 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM task_projects WHERE is_inbox = 1)",
);
if (inbox.affectedRows) console.log('Added the "No project" board');

// Task boards: every project gets the three default columns once, and tasks from before columns
// existed (or made by older code) are placed in the column matching their status.
const [columnless] = await connection.query('SELECT p.id FROM task_projects p WHERE NOT EXISTS (SELECT 1 FROM task_columns c WHERE c.project_id = p.id)');
for (const { id } of columnless) {
  await connection.query(
    "INSERT INTO task_columns (project_id, name, sort_order, is_done, legacy_status) VALUES (?, 'To do', 1, 0, 'todo'), (?, 'In progress', 2, 0, 'doing'), (?, 'Done', 3, 1, 'done')",
    [id, id, id],
  );
}
if (columnless.length) console.log(`Gave ${columnless.length} task projects their default columns`);
const [placed] = await connection.query(
  'UPDATE tasks t JOIN task_columns c ON c.project_id = t.project_id AND c.legacy_status = t.status SET t.column_id = c.id WHERE t.column_id IS NULL',
);
if (placed.affectedRows) console.log(`Placed ${placed.affectedRows} tasks in their columns`);
const [columnIndex] = await connection.query("SHOW INDEX FROM tasks WHERE Key_name = 'idx_tasks_column'");
if (!columnIndex.length) await connection.query('ALTER TABLE tasks ADD KEY idx_tasks_column (column_id, position)');

// Product enquiries from before the pipeline existed get a stage from their old inbox status, once.
const [staged] = await connection.query(
  `UPDATE enquiries SET stage = CASE status WHEN 'archived' THEN 'cancelled' WHEN 'read' THEN 'contacted' ELSE 'unread' END,
     stage_changed_at = UTC_TIMESTAMP()
   WHERE product IS NOT NULL AND stage IS NULL`,
);
if (staged.affectedRows) console.log(`Gave ${staged.affectedRows} existing product enquiries a pipeline stage`);

const [tables] = await connection.query('SHOW TABLES');
console.log('Schema applied. Tables:', tables.map(row => Object.values(row)[0]).join(', '));
await connection.end();
