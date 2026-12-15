import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { db } from './db';

// Product onboarding: the query pipeline (admin Queries), products' demo settings, packages and plans
// (admin Products), clients, billing and portal access (admin Clients). The customer portal
// (../customer-portal) reads and writes the same tables; their definitions are in db/schema.sql.

type Row<T> = T & RowDataPacket;

export const ACTOR = 'Squaberry team';

// --- Query pipeline ---------------------------------------------------------------------------

export const stages = ['unread', 'contacted', 'meeting_booked', 'in_progress', 'payment_done', 'completed', 'cancelled'] as const;
export type Stage = (typeof stages)[number];
export const stageLabel: Record<Stage, string> = {
  unread: 'Unread',
  contacted: 'Contacted',
  meeting_booked: 'Meeting booked',
  in_progress: 'In progress',
  payment_done: 'Payment done',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
export const isStage = (value: unknown): value is Stage => stages.includes(value as Stage);

export type Query = {
  id: number;
  name: string;
  email: string;
  company: string | null;
  topic: string | null;
  message: string;
  source_page: string | null;
  product: string;
  phone: string | null;
  stage: Stage;
  referrer: string | null;
  answers: string | null;
  demo_product: string | null;
  demo_sent_at: Date | null;
  meeting_at: Date | null;
  meeting_notes: string | null;
  cancel_reason: string | null;
  payment_plan_id: number | null;
  payment_amount_pence: number | null;
  payment_link_url: string | null;
  payment_link_sent_at: Date | null;
  client_id: number | null;
  stage_changed_at: Date | null;
  created_at: Date;
};

const queryColumns = `id, name, email, company, topic, message, source_page, product, phone, stage, referrer, answers, demo_product,
  demo_sent_at, meeting_at, meeting_notes, cancel_reason, payment_plan_id, payment_amount_pence, payment_link_url,
  payment_link_sent_at, client_id, stage_changed_at, created_at`;

export async function listQueries(stage: Stage | 'all', product: string | null): Promise<Query[]> {
  const where = ['product IS NOT NULL', 'stage IS NOT NULL'];
  const params: string[] = [];
  if (stage !== 'all') { where.push('stage = ?'); params.push(stage); }
  if (product) { where.push('product = ?'); params.push(product); }
  const [rows] = await db().execute<Row<Query>[]>(
    `SELECT ${queryColumns} FROM enquiries WHERE ${where.join(' AND ')} ORDER BY COALESCE(stage_changed_at, created_at) DESC, id DESC LIMIT 500`,
    params,
  );
  return rows;
}

export async function countQueries(product: string | null): Promise<Record<Stage | 'all', number>> {
  const [rows] = await db().execute<Row<{ stage: Stage; total: number }>[]>(
    `SELECT stage, COUNT(*) AS total FROM enquiries WHERE product IS NOT NULL AND stage IS NOT NULL ${product ? 'AND product = ?' : ''} GROUP BY stage`,
    product ? [product] : [],
  );
  const counts = Object.fromEntries([...stages, 'all'].map(key => [key, 0])) as Record<Stage | 'all', number>;
  for (const row of rows) {
    counts[row.stage] = Number(row.total);
    counts.all += Number(row.total);
  }
  return counts;
}

export async function getQuery(id: number): Promise<Query | null> {
  const [rows] = await db().execute<Row<Query>[]>(`SELECT ${queryColumns} FROM enquiries WHERE id = ? AND product IS NOT NULL`, [id]);
  const query = rows[0] ?? null;
  // Product signups from before a stage existed start as Unread.
  if (query && !query.stage) query.stage = 'unread';
  return query;
}

export async function setStage(id: number, stage: Stage, detail?: string): Promise<void> {
  await db().execute('UPDATE enquiries SET stage = ?, stage_changed_at = UTC_TIMESTAMP() WHERE id = ?', [stage, id]);
  await logActivity({ enquiryId: id, action: 'stage', detail: `${stageLabel[stage]}${detail ? `: ${detail}` : ''}` });
}

export async function recordDemoSent(id: number, productSlug: string): Promise<void> {
  await db().execute('UPDATE enquiries SET demo_product = ?, demo_sent_at = UTC_TIMESTAMP() WHERE id = ?', [productSlug, id]);
  await logActivity({ enquiryId: id, action: 'demo_email', detail: productSlug });
}

export async function recordMeeting(id: number, at: Date, notes: string | null): Promise<void> {
  await db().execute(
    "UPDATE enquiries SET meeting_at = ?, meeting_notes = ?, stage = 'meeting_booked', stage_changed_at = UTC_TIMESTAMP() WHERE id = ?",
    [at, notes, id],
  );
  await logActivity({ enquiryId: id, action: 'meeting', detail: at.toISOString() });
}

export async function cancelQuery(id: number, reason: string): Promise<void> {
  await db().execute("UPDATE enquiries SET stage = 'cancelled', cancel_reason = ?, stage_changed_at = UTC_TIMESTAMP() WHERE id = ?", [reason, id]);
  await logActivity({ enquiryId: id, action: 'stage', detail: `Cancelled: ${reason}` });
}

export async function recordPaymentLink(id: number, planId: number | null, amountPence: number, url: string): Promise<void> {
  await db().execute(
    'UPDATE enquiries SET payment_plan_id = ?, payment_amount_pence = ?, payment_link_url = ?, payment_link_sent_at = UTC_TIMESTAMP() WHERE id = ?',
    [planId, amountPence, url, id],
  );
  await logActivity({ enquiryId: id, action: 'payment_link', detail: url.slice(0, 200) });
}

// --- Activity -------------------------------------------------------------------------------

export type Activity = { id: number; actor: string; action: string; detail: string | null; created_at: Date };

export async function logActivity(entry: { enquiryId?: number | null; clientId?: number | null; actor?: string; action: string; detail?: string | null }): Promise<void> {
  await db().execute(
    'INSERT INTO activity_log (enquiry_id, client_id, actor, action, detail) VALUES (?, ?, ?, ?, ?)',
    [entry.enquiryId ?? null, entry.clientId ?? null, (entry.actor ?? ACTOR).slice(0, 80), entry.action, entry.detail?.slice(0, 500) ?? null],
  );
}

export async function listActivity(filter: { enquiryId?: number; clientId?: number }): Promise<Activity[]> {
  const [rows] = await db().execute<Row<Activity>[]>(
    `SELECT id, actor, action, detail, created_at FROM activity_log WHERE ${filter.enquiryId ? 'enquiry_id = ?' : 'client_id = ?'} ORDER BY created_at DESC, id DESC LIMIT 100`,
    [filter.enquiryId ?? filter.clientId ?? 0],
  );
  return rows;
}

// --- Products: demo settings, packages and plans --------------------------------------------

export type ProductSettings = { product_slug: string; demo_url: string | null; demo_email: string | null; demo_password_enc: string | null };

export async function listProductSettings(): Promise<Map<string, ProductSettings>> {
  const [rows] = await db().query<Row<ProductSettings>[]>('SELECT product_slug, demo_url, demo_email, demo_password_enc FROM product_settings');
  return new Map(rows.map(row => [row.product_slug, row]));
}

export async function getProductSettings(slug: string): Promise<ProductSettings | null> {
  const [rows] = await db().execute<Row<ProductSettings>[]>('SELECT product_slug, demo_url, demo_email, demo_password_enc FROM product_settings WHERE product_slug = ?', [slug]);
  return rows[0] ?? null;
}

/** Saves demo settings; a null password keeps the stored one. */
export async function saveDemoSettings(slug: string, url: string | null, email: string | null, passwordEnc: string | null): Promise<void> {
  await db().execute(
    `INSERT INTO product_settings (product_slug, demo_url, demo_email, demo_password_enc) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE demo_url = VALUES(demo_url), demo_email = VALUES(demo_email), demo_password_enc = COALESCE(VALUES(demo_password_enc), demo_password_enc)`,
    [slug, url, email, passwordEnc],
  );
}

export type Plan = { id: number; package_id: number; label: string; billing: 'month' | 'year' | 'one_off'; amount_pence: number | null; currency: string; active: number };
export type Package = { id: number; product_slug: string; name: string; description: string | null; features: string | null; status: 'active' | 'quote' | 'hidden'; sort_order: number; plans: Plan[]; clients: number };

export async function listPackages(slug: string | null): Promise<Package[]> {
  const [packages] = await db().execute<Row<Omit<Package, 'plans' | 'clients'>>[]>(
    `SELECT id, product_slug, name, description, features, status, sort_order FROM product_packages ${slug ? 'WHERE product_slug = ?' : ''} ORDER BY product_slug, sort_order, id`,
    slug ? [slug] : [],
  );
  if (!packages.length) return [];
  const ids = packages.map(p => p.id);
  const [plans] = await db().query<Row<Plan>[]>(
    `SELECT id, package_id, label, billing, amount_pence, currency, active FROM package_plans WHERE package_id IN (${ids.map(() => '?').join(',')}) ORDER BY sort_order, id`,
    ids,
  );
  const [counts] = await db().query<Row<{ product_slug: string; package_name: string; total: number }>[]>(
    'SELECT product_slug, package_name, COUNT(*) AS total FROM client_products GROUP BY product_slug, package_name',
  );
  return packages.map(p => ({
    ...p,
    plans: plans.filter(plan => plan.package_id === p.id),
    clients: Number(counts.find(c => c.product_slug === p.product_slug && c.package_name === p.name)?.total ?? 0),
  }));
}

export async function savePackage(input: { id: number | null; productSlug: string; name: string; description: string | null; features: string | null; status: Package['status'] }): Promise<number> {
  if (input.id) {
    await db().execute(
      'UPDATE product_packages SET name = ?, description = ?, features = ?, status = ? WHERE id = ? AND product_slug = ?',
      [input.name, input.description, input.features, input.status, input.id, input.productSlug],
    );
    return input.id;
  }
  const [result] = await db().execute<ResultSetHeader>(
    `INSERT INTO product_packages (product_slug, name, description, features, status, sort_order)
     SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM product_packages WHERE product_slug = ?`,
    [input.productSlug, input.name, input.description, input.features, input.status, input.productSlug],
  );
  return result.insertId;
}

// Clears a product's setup: all its packages (their plans cascade) and its demo login. Clients keep
// what they bought (client_products holds the package name and price as text).
export async function clearProductSetup(slug: string): Promise<void> {
  await db().execute('DELETE FROM product_packages WHERE product_slug = ?', [slug]);
  await db().execute('DELETE FROM product_settings WHERE product_slug = ?', [slug]);
}

export async function deletePackage(id: number): Promise<void> {
  await db().execute('DELETE FROM product_packages WHERE id = ?', [id]);
}

export async function addPlan(packageId: number, label: string, billing: Plan['billing'], amountPence: number | null): Promise<void> {
  await db().execute(
    `INSERT INTO package_plans (package_id, label, billing, amount_pence, sort_order)
     SELECT ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM package_plans WHERE package_id = ?`,
    [packageId, label, billing, amountPence, packageId],
  );
}

export async function deletePlan(id: number): Promise<void> {
  await db().execute('DELETE FROM package_plans WHERE id = ?', [id]);
}

export async function getPlan(id: number): Promise<(Plan & { package_name: string; product_slug: string }) | null> {
  const [rows] = await db().execute<Row<Plan & { package_name: string; product_slug: string }>[]>(
    `SELECT pl.id, pl.package_id, pl.label, pl.billing, pl.amount_pence, pl.currency, pl.active, pk.name AS package_name, pk.product_slug
     FROM package_plans pl JOIN product_packages pk ON pk.id = pl.package_id WHERE pl.id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

// --- Clients ---------------------------------------------------------------------------------

export type Client = { id: number; organisation: string; status: 'active' | 'expired'; stripe_customer_id: string | null; enquiry_id: number | null; referrer: string | null; notes: string | null; created_at: Date };
export type ClientProduct = {
  id: number; client_id: number; product_slug: string; package_name: string | null; plan_label: string | null; billing: Plan['billing'] | null;
  amount_pence: number | null; currency: string; stage: 'payment' | 'training' | 'live' | 'paused'; live_url: string | null; admin_url: string | null;
  next_step: string | null; next_step_at: Date | null; started_at: Date | null; next_payment_at: Date | null; stripe_subscription_id: string | null;
  custom_domain: string | null; domain_verified_at: Date | null; logo_url: string | null; theme_colours: string | null;
};
export type ClientListItem = ClientProduct & { organisation: string; client_status: Client['status']; contact: string | null; failed_invoices: number };

const clientProductColumns = `cp.id, cp.client_id, cp.product_slug, cp.package_name, cp.plan_label, cp.billing, cp.amount_pence, cp.currency, cp.stage, cp.live_url,
  cp.admin_url, cp.next_step, cp.next_step_at, cp.started_at, cp.next_payment_at, cp.stripe_subscription_id, cp.custom_domain, cp.domain_verified_at, cp.logo_url, cp.theme_colours`;

export async function listClientsForProduct(product: string | null, status: Client['status'] | 'all'): Promise<ClientListItem[]> {
  const where: string[] = [];
  const params: string[] = [];
  if (product) { where.push('cp.product_slug = ?'); params.push(product); }
  if (status !== 'all') { where.push('c.status = ?'); params.push(status); }
  const [rows] = await db().execute<Row<ClientListItem>[]>(
    `SELECT ${clientProductColumns}, c.organisation, c.status AS client_status,
       (SELECT u.name FROM portal_users u WHERE u.client_id = c.id AND u.removed_at IS NULL ORDER BY u.role = 'owner' DESC, u.id LIMIT 1) AS contact,
       (SELECT COUNT(*) FROM invoices i WHERE i.client_id = c.id AND i.status = 'failed') AS failed_invoices
     FROM client_products cp JOIN clients c ON c.id = cp.client_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY c.status = 'expired', cp.next_payment_at IS NULL, cp.next_payment_at, c.organisation LIMIT 500`,
    params,
  );
  return rows;
}

export async function countClients(): Promise<{ byProduct: Map<string, number>; active: number; expired: number }> {
  const [byProduct] = await db().query<Row<{ product_slug: string; total: number }>[]>('SELECT product_slug, COUNT(DISTINCT client_id) AS total FROM client_products GROUP BY product_slug');
  const [byStatus] = await db().query<Row<{ status: Client['status']; total: number }>[]>('SELECT status, COUNT(*) AS total FROM clients GROUP BY status');
  return {
    byProduct: new Map(byProduct.map(row => [row.product_slug, Number(row.total)])),
    active: Number(byStatus.find(row => row.status === 'active')?.total ?? 0),
    expired: Number(byStatus.find(row => row.status === 'expired')?.total ?? 0),
  };
}

// Deletes a client and everything that belongs to it: products, invoices, portal users (with their
// sign-in links and sessions) and requests cascade; activity is removed and the original query is
// unlinked (it stays in Queries). Stripe isn't touched: cancel any subscription there first.
export async function deleteClient(id: number): Promise<{ organisation: string; enquiryId: number | null } | null> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<Row<{ organisation: string; enquiry_id: number | null }>[]>('SELECT organisation, enquiry_id FROM clients WHERE id = ? FOR UPDATE', [id]);
    const client = rows[0];
    if (!client) { await connection.rollback(); return null; }
    await connection.execute('UPDATE enquiries SET client_id = NULL WHERE client_id = ?', [id]);
    await connection.execute('DELETE FROM activity_log WHERE client_id = ?', [id]);
    await connection.execute('DELETE FROM clients WHERE id = ?', [id]);
    await connection.commit();
    return { organisation: client.organisation, enquiryId: client.enquiry_id };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getClient(id: number): Promise<Client | null> {
  const [rows] = await db().execute<Row<Client>[]>('SELECT id, organisation, status, stripe_customer_id, enquiry_id, referrer, notes, created_at FROM clients WHERE id = ?', [id]);
  return rows[0] ?? null;
}

export async function listClientProducts(clientId: number): Promise<ClientProduct[]> {
  const [rows] = await db().execute<Row<ClientProduct>[]>(`SELECT ${clientProductColumns} FROM client_products cp WHERE cp.client_id = ? ORDER BY cp.id`, [clientId]);
  return rows;
}

export async function updateClientProduct(clientId: number, id: number, fields: Partial<Pick<ClientProduct, 'stage' | 'live_url' | 'admin_url' | 'next_step' | 'next_step_at' | 'next_payment_at' | 'custom_domain' | 'logo_url' | 'theme_colours' | 'package_name' | 'plan_label' | 'amount_pence' | 'billing'>>): Promise<void> {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (!keys.length) return;
  await db().execute(
    `UPDATE client_products SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ? AND client_id = ?`,
    [...keys.map(key => fields[key] ?? null), id, clientId],
  );
}

export async function setDomainVerified(clientId: number, id: number, verified: boolean): Promise<void> {
  await db().execute(`UPDATE client_products SET domain_verified_at = ${verified ? 'UTC_TIMESTAMP()' : 'NULL'} WHERE id = ? AND client_id = ?`, [id, clientId]);
}

export async function updateClient(id: number, fields: Partial<Pick<Client, 'organisation' | 'status' | 'notes'>>): Promise<void> {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (!keys.length) return;
  await db().execute(`UPDATE clients SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ?`, [...keys.map(key => fields[key] ?? null), id]);
}

export type Invoice = { id: number; description: string; amount_pence: number; currency: string; status: 'paid' | 'open' | 'failed' | 'void'; issued_at: Date; paid_at: Date | null; pdf_url: string | null; stripe_invoice_id: string | null };

export async function listInvoices(clientId: number): Promise<Invoice[]> {
  const [rows] = await db().execute<Row<Invoice>[]>(
    'SELECT id, description, amount_pence, currency, status, issued_at, paid_at, pdf_url, stripe_invoice_id FROM invoices WHERE client_id = ? ORDER BY issued_at DESC, id DESC',
    [clientId],
  );
  return rows;
}

export async function addInvoice(clientId: number, input: { description: string; amountPence: number; currency?: string; status: Invoice['status']; stripeInvoiceId?: string | null; pdfUrl?: string | null; issuedAt?: Date | null; paidAt?: Date | null }): Promise<void> {
  await db().execute(
    `INSERT INTO invoices (client_id, description, amount_pence, currency, status, issued_at, paid_at, pdf_url, stripe_invoice_id)
     VALUES (?, ?, ?, ?, ?, COALESCE(?, UTC_DATE()), ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), paid_at = VALUES(paid_at), pdf_url = COALESCE(VALUES(pdf_url), pdf_url), amount_pence = VALUES(amount_pence)`,
    [clientId, input.description.slice(0, 160), input.amountPence, (input.currency ?? 'GBP').toUpperCase(), input.status, input.issuedAt ?? null, input.paidAt ?? null, input.pdfUrl ?? null, input.stripeInvoiceId ?? null],
  );
}

export type PortalUser = { id: number; client_id: number; name: string; email: string; phone: string | null; role: 'owner' | 'member'; last_sign_in_at: Date | null; terms_accepted_at: Date | null; created_at: Date };

export async function listPortalUsers(clientId: number): Promise<PortalUser[]> {
  const [rows] = await db().execute<Row<PortalUser>[]>(
    "SELECT id, client_id, name, email, phone, role, last_sign_in_at, terms_accepted_at, created_at FROM portal_users WHERE client_id = ? AND removed_at IS NULL ORDER BY role = 'owner' DESC, id",
    [clientId],
  );
  return rows;
}

/** Adds (or restores) a portal user for this client. Fails if the email belongs to another client. */
export async function addPortalUser(clientId: number, name: string, email: string, phone: string | null, role: PortalUser['role']): Promise<number | null> {
  const [existing] = await db().execute<Row<{ id: number; client_id: number }>[]>('SELECT id, client_id FROM portal_users WHERE email = ?', [email]);
  if (existing[0]) {
    if (existing[0].client_id !== clientId) return null;
    await db().execute('UPDATE portal_users SET name = ?, removed_at = NULL WHERE id = ?', [name, existing[0].id]);
    return existing[0].id;
  }
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO portal_users (client_id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)',
    [clientId, name, email, phone, role],
  );
  return result.insertId;
}

export async function removePortalUser(clientId: number, userId: number): Promise<void> {
  await db().execute('UPDATE portal_users SET removed_at = UTC_TIMESTAMP() WHERE id = ? AND client_id = ?', [userId, clientId]);
  await db().execute('DELETE FROM portal_sessions WHERE user_id = ?', [userId]);
}

/** A one-time portal sign-in link (24 hours). Only its hash is stored; the raw token goes in the email. */
export async function createPortalInvite(userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  await db().execute(
    "INSERT INTO portal_login_tokens (user_id, token_hash, purpose, expires_at) VALUES (?, ?, 'invite', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))",
    [userId, hash],
  );
  return token;
}

export const portalUrl = () => (process.env.PORTAL_URL || 'https://my.squaberry.co.uk').replace(/\/+$/, '');

export type ClientRequest = { id: number; kind: 'message' | 'call' | 'upgrade' | 'product'; product_slug: string | null; subject: string; message: string; status: 'new' | 'in_review' | 'answered' | 'booked' | 'closed'; reply: string | null; created_at: Date; author: string | null; author_email: string | null };

export async function listClientRequests(clientId: number): Promise<ClientRequest[]> {
  const [rows] = await db().execute<Row<ClientRequest>[]>(
    `SELECT r.id, r.kind, r.product_slug, r.subject, r.message, r.status, r.reply, r.created_at, u.name AS author, u.email AS author_email
     FROM client_requests r LEFT JOIN portal_users u ON u.id = r.user_id WHERE r.client_id = ? ORDER BY r.created_at DESC, r.id DESC`,
    [clientId],
  );
  return rows;
}

export async function answerRequest(clientId: number, id: number, status: ClientRequest['status'], reply: string | null): Promise<void> {
  await db().execute('UPDATE client_requests SET status = ?, reply = COALESCE(?, reply) WHERE id = ? AND client_id = ?', [status, reply, id, clientId]);
}

export async function countOpenRequests(): Promise<number> {
  const [rows] = await db().query<Row<{ total: number }>[]>("SELECT COUNT(*) AS total FROM client_requests WHERE status IN ('new', 'in_review')");
  return Number(rows[0]?.total ?? 0);
}

// --- Payment: query → client ---------------------------------------------------------------

export type PaymentResult = { clientId: number; ownerId: number | null; isNewOwner: boolean };

/**
 * Turns a paid query into a client: creates the client (or uses the existing one), adds the product
 * with its package and plan, records the invoice, adds the contact as a portal user and moves the
 * query to Payment done. Used by the Stripe webhook and by "Mark as paid" in the admin.
 * Safe to call twice for the same query: a query that already has a client is left alone.
 */
export async function completePayment(enquiryId: number, stripe: { customerId?: string | null; subscriptionId?: string | null; amountPence?: number | null; invoiceId?: string | null; pdfUrl?: string | null } = {}): Promise<PaymentResult | null> {
  const query = await getQuery(enquiryId);
  if (!query) return null;
  if (query.stage === 'payment_done' || query.stage === 'completed') {
    return query.client_id ? { clientId: query.client_id, ownerId: null, isNewOwner: false } : null;
  }
  const plan = query.payment_plan_id ? await getPlan(query.payment_plan_id) : null;
  const amount = stripe.amountPence ?? query.payment_amount_pence ?? plan?.amount_pence ?? 0;

  let clientId = query.client_id;
  if (!clientId) {
    const [result] = await db().execute<ResultSetHeader>(
      "INSERT INTO clients (organisation, status, stripe_customer_id, enquiry_id, referrer) VALUES (?, 'active', ?, ?, ?)",
      [query.company || query.name, stripe.customerId ?? null, query.id, query.referrer],
    );
    clientId = result.insertId;
  } else {
    await db().execute("UPDATE clients SET status = 'active', stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?", [stripe.customerId ?? null, clientId]);
  }

  const billing = plan?.billing ?? 'one_off';
  const recurring = billing === 'month' || billing === 'year';
  await db().execute(
    `INSERT INTO client_products (client_id, product_slug, package_name, plan_label, billing, amount_pence, stage, started_at, next_payment_at, stripe_subscription_id, next_step)
     VALUES (?, ?, ?, ?, ?, ?, 'payment', UTC_DATE(), ${recurring ? `DATE_ADD(UTC_DATE(), INTERVAL 1 ${billing === 'year' ? 'YEAR' : 'MONTH'})` : 'NULL'}, ?, 'Training session')`,
    [clientId, query.product, plan?.package_name ?? null, plan?.label ?? null, billing, recurring ? plan?.amount_pence ?? amount : amount, stripe.subscriptionId ?? null],
  );
  if (amount > 0) {
    await addInvoice(clientId, {
      description: plan ? `${plan.package_name} package, ${plan.label.toLowerCase()}` : 'First payment',
      amountPence: amount,
      status: 'paid',
      paidAt: new Date(),
      stripeInvoiceId: stripe.invoiceId ?? null,
      pdfUrl: stripe.pdfUrl ?? null,
    });
  }

  const users = await listPortalUsers(clientId);
  let ownerId: number | null = users.find(u => u.email === query.email.toLowerCase())?.id ?? null;
  let isNewOwner = false;
  if (!ownerId) {
    ownerId = await addPortalUser(clientId, query.name, query.email.toLowerCase(), query.phone, users.length ? 'member' : 'owner');
    isNewOwner = ownerId !== null;
  }

  await db().execute("UPDATE enquiries SET stage = 'payment_done', client_id = ?, stage_changed_at = UTC_TIMESTAMP() WHERE id = ?", [clientId, enquiryId]);
  await logActivity({ enquiryId, clientId, action: 'stage', detail: `Payment done${stripe.customerId ? ' (Stripe)' : ' (marked by hand)'}` });
  return { clientId, ownerId, isNewOwner };
}

/** Stripe invoice events: keeps invoices, next payment dates and client status in step. */
export async function recordStripeInvoice(input: { customerId: string; subscriptionId: string | null; invoiceId: string; amountPence: number; currency: string; status: Invoice['status']; description: string; pdfUrl: string | null; periodEnd: Date | null }): Promise<boolean> {
  const [clients] = await db().execute<Row<{ id: number }>[]>('SELECT id FROM clients WHERE stripe_customer_id = ? LIMIT 1', [input.customerId]);
  const clientId = clients[0]?.id;
  if (!clientId) return false;
  await addInvoice(clientId, { description: input.description, amountPence: input.amountPence, currency: input.currency, status: input.status, stripeInvoiceId: input.invoiceId, pdfUrl: input.pdfUrl, paidAt: input.status === 'paid' ? new Date() : null });
  if (input.status === 'paid' && input.subscriptionId && input.periodEnd) {
    await db().execute('UPDATE client_products SET next_payment_at = ? WHERE stripe_subscription_id = ?', [input.periodEnd, input.subscriptionId]);
    await db().execute("UPDATE clients SET status = 'active' WHERE id = ?", [clientId]);
  }
  await logActivity({ clientId, actor: 'Stripe', action: input.status === 'paid' ? 'invoice_paid' : 'invoice_failed', detail: input.description });
  return true;
}

export async function expireSubscription(subscriptionId: string): Promise<void> {
  const [rows] = await db().execute<Row<{ client_id: number }>[]>('SELECT client_id FROM client_products WHERE stripe_subscription_id = ? LIMIT 1', [subscriptionId]);
  const clientId = rows[0]?.client_id;
  if (!clientId) return;
  await db().execute("UPDATE client_products SET stage = 'paused', next_payment_at = NULL WHERE stripe_subscription_id = ?", [subscriptionId]);
  await db().execute(
    "UPDATE clients SET status = 'expired' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM client_products WHERE client_id = ? AND stage <> 'paused')",
    [clientId, clientId],
  );
  await logActivity({ clientId, actor: 'Stripe', action: 'subscription_ended', detail: subscriptionId });
}

export async function attachStripeIds(enquiryId: number, customerId: string | null, subscriptionId: string | null): Promise<void> {
  const query = await getQuery(enquiryId);
  if (!query?.client_id) return;
  if (customerId) await db().execute('UPDATE clients SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?', [customerId, query.client_id]);
  if (subscriptionId) {
    await db().execute(
      'UPDATE client_products SET stripe_subscription_id = ? WHERE client_id = ? AND product_slug = ? AND stripe_subscription_id IS NULL ORDER BY id DESC LIMIT 1',
      [subscriptionId, query.client_id, query.product],
    );
  }
}
