-- Squaberry database schema. Applied by `npm run db:migrate`; every statement is safe to re-run.

CREATE TABLE IF NOT EXISTS enquiries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  company VARCHAR(120) NULL,
  topic VARCHAR(60) NULL,
  message TEXT NOT NULL,
  source_page VARCHAR(120) NULL,
  product VARCHAR(60) NULL,
  phone VARCHAR(40) NULL,
  status ENUM('new', 'read', 'archived') NOT NULL DEFAULT 'new',
  -- Product queries only (product IS NOT NULL): the onboarding pipeline shown in admin Queries.
  stage ENUM('unread', 'contacted', 'meeting_booked', 'in_progress', 'payment_done', 'completed', 'cancelled') NULL,
  referrer VARCHAR(60) NULL,
  answers TEXT NULL,
  demo_product VARCHAR(60) NULL,
  demo_sent_at DATETIME NULL,
  meeting_at DATETIME NULL,
  meeting_notes TEXT NULL,
  cancel_reason VARCHAR(300) NULL,
  payment_plan_id INT UNSIGNED NULL,
  payment_amount_pence INT UNSIGNED NULL,
  payment_link_url VARCHAR(500) NULL,
  payment_link_sent_at DATETIME NULL,
  client_id INT UNSIGNED NULL,
  stage_changed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_enquiries_status_created (status, created_at),
  KEY idx_enquiries_stage (stage, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portfolio_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  service_slug VARCHAR(60) NOT NULL,
  title VARCHAR(120) NOT NULL,
  client VARCHAR(120) NULL,
  summary VARCHAR(400) NULL,
  site_url VARCHAR(500) NULL,
  image_url VARCHAR(500) NULL,
  slug VARCHAR(140) NULL,
  intro VARCHAR(600) NULL,
  scope VARCHAR(600) NULL,
  overview TEXT NULL,
  challenge TEXT NULL,
  solution TEXT NULL,
  results TEXT NULL,
  gallery TEXT NULL,
  quote TEXT NULL,
  quote_name VARCHAR(120) NULL,
  quote_role VARCHAR(120) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  published TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_portfolio_slug (slug),
  KEY idx_portfolio_service (service_slug, published, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "Am I a Muslim?" quiz (public/oneness.html, served by app/api/oneness/route.ts).
-- One running total row (id = 1), per-question counts, and people who asked to be contacted.
CREATE TABLE IF NOT EXISTS oneness_stats (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  tried INT UNSIGNED NOT NULL DEFAULT 0,
  passed INT UNSIGNED NOT NULL DEFAULT 0,
  failed INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oneness_reasons (
  question_id VARCHAR(40) NOT NULL PRIMARY KEY,
  failed INT UNSIGNED NOT NULL DEFAULT 0,
  unsure INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oneness_leads (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  contact VARCHAR(120) NOT NULL,
  result ENUM('failed', 'unsure', 'passed') NOT NULL,
  failed_ids VARCHAR(1000) NOT NULL DEFAULT '',
  unsure_ids VARCHAR(1000) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_oneness_leads_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Team logins created in the admin (/admin/users). They sign in on /admin/login with their email.
-- Role 'presentations' can only open the private presentations at /admin/presentations.
-- Passwords are stored as scrypt hashes (lib/password-hash.mjs), never as plain text.
CREATE TABLE IF NOT EXISTS team_users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(160) NOT NULL,
  role ENUM('presentations', 'business_developer', 'administrator', 'hr_finance') NOT NULL DEFAULT 'presentations',
  password_hash VARCHAR(255) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  -- Email sign-up: SHA-256 of the one-time link's token (the raw token is only in the email).
  invite_token_hash CHAR(64) NULL,
  invite_expires_at DATETIME NULL,
  signed_up_at TIMESTAMP NULL,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_team_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Files of the private presentations, uploaded by `npm run presentations:upload` from the
-- gitignored presentations/<slug>/ folders (the repository is public, so decks never go in git).
CREATE TABLE IF NOT EXISTS presentation_files (
  slug VARCHAR(60) NOT NULL,
  path VARCHAR(200) NOT NULL,
  content MEDIUMBLOB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (slug, path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===========================================================================================
-- Product onboarding: query pipeline, products, clients, billing and the customer portal.
-- The admin (this repo) and the customer portal (../customer-portal, my.squaberry.co.uk) share
-- these tables; this file is their single source. Every change here is additive.
-- ===========================================================================================

-- Per-product settings the admin edits (the product copy itself stays in lib/products.ts).
-- The demo password is encrypted (lib/secret-box.ts, key from ADMIN_SESSION_SECRET).
CREATE TABLE IF NOT EXISTS product_settings (
  product_slug VARCHAR(60) NOT NULL PRIMARY KEY,
  demo_url VARCHAR(500) NULL,
  demo_email VARCHAR(160) NULL,
  demo_password_enc VARCHAR(500) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Any number of packages per product, each with any number of plans (monthly, yearly, one-off).
CREATE TABLE IF NOT EXISTS product_packages (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_slug VARCHAR(60) NOT NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(300) NULL,
  features TEXT NULL,
  status ENUM('active', 'quote', 'hidden') NOT NULL DEFAULT 'active',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_packages_product (product_slug, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS package_plans (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  package_id INT UNSIGNED NOT NULL,
  label VARCHAR(60) NOT NULL,
  billing ENUM('month', 'year', 'one_off') NOT NULL DEFAULT 'month',
  amount_pence INT UNSIGNED NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_plans_package (package_id, sort_order),
  CONSTRAINT fk_plans_package FOREIGN KEY (package_id) REFERENCES product_packages (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A client: an organisation that has paid for at least one product.
CREATE TABLE IF NOT EXISTS clients (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organisation VARCHAR(160) NOT NULL,
  status ENUM('active', 'expired') NOT NULL DEFAULT 'active',
  stripe_customer_id VARCHAR(64) NULL,
  enquiry_id INT UNSIGNED NULL,
  referrer VARCHAR(60) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_clients_status (status),
  KEY idx_clients_stripe (stripe_customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What a client has: one row per product, with its package, plan, stage, instance and branding.
CREATE TABLE IF NOT EXISTS client_products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  product_slug VARCHAR(60) NOT NULL,
  package_name VARCHAR(80) NULL,
  plan_label VARCHAR(60) NULL,
  billing ENUM('month', 'year', 'one_off') NULL,
  amount_pence INT UNSIGNED NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  stage ENUM('payment', 'training', 'live', 'paused') NOT NULL DEFAULT 'payment',
  live_url VARCHAR(500) NULL,
  admin_url VARCHAR(500) NULL,
  next_step VARCHAR(160) NULL,
  next_step_at DATETIME NULL,
  started_at DATE NULL,
  next_payment_at DATE NULL,
  stripe_subscription_id VARCHAR(64) NULL,
  custom_domain VARCHAR(253) NULL,
  domain_verified_at DATETIME NULL,
  logo_url VARCHAR(500) NULL,
  theme_colours VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_client_products_client (client_id),
  KEY idx_client_products_product (product_slug),
  KEY idx_client_products_subscription (stripe_subscription_id),
  CONSTRAINT fk_client_products_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A copy of each invoice (Stripe stays the record for money; the webhook keeps these in sync).
CREATE TABLE IF NOT EXISTS invoices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  description VARCHAR(160) NOT NULL,
  amount_pence INT UNSIGNED NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  status ENUM('paid', 'open', 'failed', 'void') NOT NULL DEFAULT 'open',
  issued_at DATE NOT NULL,
  paid_at DATE NULL,
  pdf_url VARCHAR(500) NULL,
  stripe_invoice_id VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_invoices_stripe (stripe_invoice_id),
  KEY idx_invoices_client (client_id, issued_at),
  CONSTRAINT fk_invoices_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- People who can sign in to the customer portal. No passwords: sign-in is by one-time email link.
CREATE TABLE IF NOT EXISTS portal_users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(40) NULL,
  role ENUM('owner', 'member') NOT NULL DEFAULT 'member',
  email_onboarding TINYINT(1) NOT NULL DEFAULT 1,
  email_news TINYINT(1) NOT NULL DEFAULT 0,
  terms_accepted_at DATETIME NULL,
  last_sign_in_at DATETIME NULL,
  removed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_portal_users_email (email),
  KEY idx_portal_users_client (client_id),
  CONSTRAINT fk_portal_users_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One-time sign-in links (only a SHA-256 hash of each token is stored).
CREATE TABLE IF NOT EXISTS portal_login_tokens (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  purpose ENUM('sign_in', 'invite') NOT NULL DEFAULT 'sign_in',
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_portal_tokens_hash (token_hash),
  KEY idx_portal_tokens_user (user_id),
  CONSTRAINT fk_portal_tokens_user FOREIGN KEY (user_id) REFERENCES portal_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Portal sessions (hash of the cookie value), so "sign out on every device" can end them all.
CREATE TABLE IF NOT EXISTS portal_sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  session_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  last_seen_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_portal_sessions_hash (session_hash),
  KEY idx_portal_sessions_user (user_id),
  CONSTRAINT fk_portal_sessions_user FOREIGN KEY (user_id) REFERENCES portal_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Messages, call requests and upgrade requests sent from the portal, with the team's reply.
CREATE TABLE IF NOT EXISTS client_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  kind ENUM('message', 'call', 'upgrade', 'product') NOT NULL DEFAULT 'message',
  product_slug VARCHAR(60) NULL,
  subject VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('new', 'in_review', 'answered', 'booked', 'closed') NOT NULL DEFAULT 'new',
  reply TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_client_requests_client (client_id, created_at),
  CONSTRAINT fk_client_requests_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Everything that happens to a product query or client: who did what, when.
CREATE TABLE IF NOT EXISTS activity_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  enquiry_id INT UNSIGNED NULL,
  client_id INT UNSIGNED NULL,
  actor VARCHAR(80) NOT NULL,
  action VARCHAR(60) NOT NULL,
  detail VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_activity_enquiry (enquiry_id, created_at),
  KEY idx_activity_client (client_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Task manager (/admin/tasks): projects, each a board of To do / In progress / Done cards.
-- share_mode and share_token run the client link (/project/<token>): private, view or edit. The one
-- is_inbox project ("No project") holds tasks that don't belong to a project yet.
CREATE TABLE IF NOT EXISTS task_projects (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  colour CHAR(7) NOT NULL DEFAULT '#b3a8ff',
  sort_order INT NOT NULL DEFAULT 0,
  is_inbox TINYINT(1) NOT NULL DEFAULT 0,
  share_mode ENUM('private', 'view', 'edit') NOT NULL DEFAULT 'private',
  share_token VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  owner VARCHAR(80) NULL,
  import_token VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL, -- its import link (/api/v1/task-import/<token>)
  import_used_at DATETIME NULL,
  hourly_rate INT UNSIGNED NULL, -- what the client pays for an hour, in pence, for work reports
  rate_currency CHAR(3) NOT NULL DEFAULT 'GBP',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  notes TEXT NULL,
  status ENUM('todo', 'doing', 'done') NOT NULL DEFAULT 'todo',
  position INT NOT NULL DEFAULT 0,
  assignee VARCHAR(80) NULL,
  start_date DATE NULL, -- when it's planned to start; none means the day it was added
  due_date DATE NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  parent_id INT UNSIGNED NULL, -- a child task under another card (one level)
  email_id INT UNSIGNED NULL, -- the forwarded email it was made from (task_emails)
  minutes INT UNSIGNED NULL, -- time spent, for work reports; none means nobody has said
  minutes_estimated TINYINT(1) NOT NULL DEFAULT 0, -- an AI worked the time out, and nobody has checked it
  import_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL, -- "<project id>:<the sender's id>" when it came through an import link
  UNIQUE KEY uniq_tasks_import (import_key),
  KEY idx_tasks_board (project_id, status, position),
  CONSTRAINT fk_tasks_parent FOREIGN KEY (parent_id) REFERENCES tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Board columns per project (To do / In progress / Done are created for each project; more can be
-- added). legacy_status links the three defaults to tasks.status from before columns existed.
CREATE TABLE IF NOT EXISTS task_columns (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  name VARCHAR(40) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_done TINYINT(1) NOT NULL DEFAULT 0,
  legacy_status ENUM('todo', 'doing', 'done') NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_task_columns_project (project_id, sort_order),
  CONSTRAINT fk_task_columns_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS task_comments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  task_id INT UNSIGNED NOT NULL,
  author VARCHAR(80) NOT NULL,
  body TEXT NOT NULL,
  for_client TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_task_comments_task (task_id, created_at),
  CONSTRAINT fk_task_comments_task FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Daily sign-off reports: the AI's summary (as edited) and the tasks it was written from, as JSON.
-- One per person per London day, plus one for the whole team; signing off again replaces it.
CREATE TABLE IF NOT EXISTS task_signoffs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  day DATE NOT NULL,
  author VARCHAR(80) NOT NULL,
  scope ENUM('mine', 'team') NOT NULL DEFAULT 'mine',
  summary TEXT NOT NULL,
  facts MEDIUMTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_task_signoffs (day, author, scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Visits to squaberry.co.uk from other websites: daily totals only, nothing about the visitor.
-- source is a client site's code (?ref=<code>) or, for any other website, its host name.
CREATE TABLE IF NOT EXISTS site_visits (
  day DATE NOT NULL,
  kind ENUM('client', 'other') NOT NULL,
  source VARCHAR(100) NOT NULL,
  visits INT UNSIGNED NOT NULL DEFAULT 0,
  tagged INT UNSIGNED NOT NULL DEFAULT 0,
  last_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (day, kind, source)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Client websites that carry our footer logo but aren't in the portfolio (those are tracked by slug).
CREATE TABLE IF NOT EXISTS tracked_sites (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  url VARCHAR(300) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tracked_sites_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Personal "speak a task" links (/speak/<token>), one per team login (user_id 0 is the site admin).
-- A link can only add tasks; it stops working when the login is switched off or the link is replaced.
CREATE TABLE IF NOT EXISTS task_speak_links (
  user_id INT UNSIGNED NOT NULL PRIMARY KEY,
  token VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMP NULL,
  UNIQUE KEY uniq_task_speak_token (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Voice notes on the Tasks page: the text of what was said, kept so it can be turned into tasks.
CREATE TABLE IF NOT EXISTS task_notes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NULL,
  body TEXT NOT NULL,
  author VARCHAR(80) NOT NULL,
  tasks_added INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_task_notes_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Files attached to tasks: private objects in DigitalOcean Spaces (lib/spaces.ts), opened through
-- /admin/tasks/files/<id>, which checks access and redirects to a short-lived signed link.
CREATE TABLE IF NOT EXISTS task_attachments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  task_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  object_key VARCHAR(300) NOT NULL,
  mime VARCHAR(120) NOT NULL,
  size INT UNSIGNED NOT NULL,
  uploaded_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,  -- the drive's "same file twice" check
  hidden_from_claude TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_task_attachments_task (task_id, created_at),
  CONSTRAINT fk_task_attachments_task FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The drive (/admin/drive): each task project's notes, folders and files. Files on a task are its
-- task_attachments; drive_files holds the ones that belong to the project itself or to a folder. File
-- names are worked out from the project and task titles (lib/drive-rules.ts), never stored.
CREATE TABLE IF NOT EXISTS drive_folders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  name VARCHAR(60) NOT NULL,
  locked TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drive_folders_project (project_id, name),
  CONSTRAINT fk_drive_folders_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS drive_files (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  folder_id INT UNSIGNED NULL,
  name VARCHAR(200) NOT NULL,
  object_key VARCHAR(300) NOT NULL,
  mime VARCHAR(120) NOT NULL,
  size INT UNSIGNED NOT NULL,
  uploaded_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  hidden_from_claude TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_drive_files_project (project_id, created_at),
  CONSTRAINT fk_drive_files_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_drive_files_folder FOREIGN KEY (folder_id) REFERENCES drive_folders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Notes are Markdown. is_first marks a project's "Start here" note, which Claude is given first.
-- version goes up with each save, so two people editing at once don't overwrite each other.
CREATE TABLE IF NOT EXISTS drive_notes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  task_id INT UNSIGNED NULL,
  folder_id INT UNSIGNED NULL,
  is_first TINYINT(1) NOT NULL DEFAULT 0,
  title VARCHAR(120) NOT NULL DEFAULT '',
  body MEDIUMTEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_by VARCHAR(80) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drive_notes_project (project_id, updated_at),
  CONSTRAINT fk_drive_notes_project FOREIGN KEY (project_id) REFERENCES task_projects (id) ON DELETE CASCADE,
  CONSTRAINT fk_drive_notes_task FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE SET NULL,
  CONSTRAINT fk_drive_notes_folder FOREIGN KEY (folder_id) REFERENCES drive_folders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The last 20 earlier versions of each note.
CREATE TABLE IF NOT EXISTS drive_note_versions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  note_id INT UNSIGNED NOT NULL,
  title VARCHAR(120) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  saved_by VARCHAR(80) NOT NULL,
  saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drive_note_versions_note (note_id, id),
  CONSTRAINT fk_drive_note_versions_note FOREIGN KEY (note_id) REFERENCES drive_notes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Deleted files and notes, kept for 30 days. No foreign keys, because what they belonged to may be gone.
-- place is '' (the project), t<task id> or f<folder id>; locked items came from a locked folder.
CREATE TABLE IF NOT EXISTS drive_bin (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('file', 'note') NOT NULL,
  project_id INT UNSIGNED NOT NULL,
  project_name VARCHAR(80) NOT NULL,
  place VARCHAR(12) NOT NULL DEFAULT '',
  place_name VARCHAR(200) NOT NULL DEFAULT '',
  locked TINYINT(1) NOT NULL DEFAULT 0,
  title VARCHAR(200) NOT NULL,
  made_by VARCHAR(80) NOT NULL,
  made_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  object_key VARCHAR(300) NULL,
  mime VARCHAR(120) NULL,
  size INT UNSIGNED NULL,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  hidden_from_claude TINYINT(1) NOT NULL DEFAULT 0,
  is_first TINYINT(1) NOT NULL DEFAULT 0,
  body MEDIUMTEXT NULL,
  deleted_by VARCHAR(80) NOT NULL,
  deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drive_bin_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Each person's key for connecting Claude to the drive (/api/drive/mcp, read only). Only its SHA-256 is
-- kept; user_id 0 is the site admin. It stops working when the login is switched off.
CREATE TABLE IF NOT EXISTS drive_keys (
  user_id INT UNSIGNED NOT NULL PRIMARY KEY,
  key_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMP NULL,
  UNIQUE KEY uniq_drive_keys_hash (key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What Claude opened in the drive, with whose key (kept for 90 days).
CREATE TABLE IF NOT EXISTS drive_claude_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  project_name VARCHAR(80) NOT NULL,
  item VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drive_claude_log_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The Squaberry Office (/admin/office): each person's room (1 to 5, or none) and avatar. user_id 0 is the
-- site admin. Names aren't stored here; where people are, knocks and chat are never saved.
CREATE TABLE IF NOT EXISTS office_people (
  user_id INT UNSIGNED NOT NULL PRIMARY KEY,
  room TINYINT UNSIGNED NULL,
  skin TINYINT UNSIGNED NOT NULL DEFAULT 1,
  top_colour TINYINT UNSIGNED NOT NULL DEFAULT 0,
  hat VARCHAR(20) NOT NULL DEFAULT 'hair',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_office_room (room)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Office Arena: each person's all-time scores and who they look like in it. user_id 0 is the site admin; guests
-- from a share link aren't counted. `was` holds the numbers from before the last reset, so it can be undone.
CREATE TABLE IF NOT EXISTS arena_scores (
  user_id INT UNSIGNED NOT NULL PRIMARY KEY,
  look VARCHAR(20) NULL,
  kills INT UNSIGNED NOT NULL DEFAULT 0,
  deaths INT UNSIGNED NOT NULL DEFAULT 0,
  wins INT UNSIGNED NOT NULL DEFAULT 0,
  matches INT UNSIGNED NOT NULL DEFAULT 0,
  best_spree SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  was VARCHAR(200) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Matches already counted, so the same result sent twice counts once (kept for a week).
CREATE TABLE IF NOT EXISTS arena_matches (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The one open link to Office Arena for people outside the team (/play/<token>). The password is encrypted
-- (lib/secret-box.ts), so the Share box can show it again.
CREATE TABLE IF NOT EXISTS arena_link (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  token CHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  password VARCHAR(255) NOT NULL,
  expires_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Our own products (Birdly AI, JustEvent) send their customers here through app/api/v1. Each key belongs
-- to one product (app = a slug in lib/connected-apps.ts); only its SHA-256 hash and last four characters are kept.
CREATE TABLE IF NOT EXISTS api_keys (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  app VARCHAR(40) NOT NULL,
  name VARCHAR(80) NOT NULL,
  key_hash CHAR(64) NOT NULL,
  hint CHAR(4) NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  UNIQUE KEY uniq_api_keys_hash (key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A copy of each product's customers. external_id is the product's own id. Money is in pence (or the
-- currency's smallest unit); balance is credit left, below zero when they owe us.
CREATE TABLE IF NOT EXISTS product_accounts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  app VARCHAR(40) NOT NULL,
  external_id VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(40) NULL,
  status ENUM('free', 'trial', 'active', 'past_due', 'paused', 'cancelled') NOT NULL,
  plan VARCHAR(80) NULL,
  billing ENUM('month', 'year', 'one_off', 'usage') NULL,
  amount INT UNSIGNED NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  balance INT NULL,
  next_payment_at DATETIME NULL,
  trial_ends_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  signed_up_at DATETIME NULL,
  admin_url VARCHAR(500) NULL,
  synced_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_product_accounts (app, external_id),
  KEY idx_product_accounts_status (app, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_account_users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_id INT UNSIGNED NOT NULL,
  external_id VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(120) NULL,
  email VARCHAR(254) NULL,
  role VARCHAR(40) NULL,
  last_seen_at DATETIME NULL,
  UNIQUE KEY uniq_product_account_users (account_id, external_id),
  CONSTRAINT fk_product_account_users FOREIGN KEY (account_id) REFERENCES product_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_invoices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_id INT UNSIGNED NOT NULL,
  external_id VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  description VARCHAR(200) NULL,
  amount INT UNSIGNED NOT NULL,
  currency CHAR(3) NOT NULL,
  status ENUM('paid', 'open', 'failed', 'void', 'refunded') NOT NULL,
  issued_at DATETIME NOT NULL,
  paid_at DATETIME NULL,
  url VARCHAR(500) NULL,
  UNIQUE KEY uniq_product_invoices (account_id, external_id),
  KEY idx_product_invoices_paid (status, paid_at),
  CONSTRAINT fk_product_invoices FOREIGN KEY (account_id) REFERENCES product_accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Products added on the API keys page, besides our own two in lib/connected-apps.ts. slug is what
-- api_keys.app and product_accounts.app hold.
CREATE TABLE IF NOT EXISTS connected_products (
  slug VARCHAR(40) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  url VARCHAR(300) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_connected_products_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Emails forwarded to TASKS_EMAIL (lib/email-tasks.ts), so each is added once. No contents are kept here:
-- the tasks made from an email point back at its row with tasks.email_id. user_id 0 is the site admin.
CREATE TABLE IF NOT EXISTS task_emails (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  mail_uid VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- where it is in the mailbox
  message_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,       -- SHA-256 of its Message-ID, once accepted
  state ENUM('waiting', 'working', 'added', 'ignored', 'failed') NOT NULL DEFAULT 'waiting',
  user_id INT UNSIGNED NULL,
  reason VARCHAR(200) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  tried_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_task_emails_uid (mail_uid),
  UNIQUE KEY uniq_task_emails_message (message_key),
  KEY idx_task_emails_state (state, tried_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
