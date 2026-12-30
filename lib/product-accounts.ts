import 'server-only';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { accountBilling, accountStatuses, appInvoiceStatuses, type AccountBilling, type AccountStatus, type AppInvoiceStatus } from './connected-apps';
import { listApps } from './app-registry';
import { db } from './db';

// Customers of our products (Birdly AI, JustEvent and any added since), as those products report them through app/api/v1:
// who they are, their plan and status, the people on the account and what they've paid. It's a copy to look
// at: nothing here is edited in the admin or sent back. They are kept apart from `clients`, which are the
// customers we set up and bill ourselves. Money is in the currency's smallest unit (pence).

type Row<T> = T & RowDataPacket;
type Fields = Record<string, unknown>;

// --- Reading what a product sent ---------------------------------------------------------------------

export type AccountProblem = { account: string; field: string; message: string };
type Values = Record<string, string | number | Date | null>;
type ReadAccount = { id: string; values: Values; users: (Values & { external_id: string })[] | null; invoices: (Values & { external_id: string })[] };

const MAX_USERS = 500;
const MAX_INVOICES = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads fields one by one, collecting what's wrong. A field that wasn't sent is left out of `values`. */
class Reader {
  values: Values = {};
  constructor(private source: Fields, private report: (field: string, message: string) => void, private path = '') {}
  private take(name: string, column: string, check: (value: unknown) => string | number | Date | undefined, wanted: string) {
    const value = this.source[name];
    if (value === undefined) return;
    if (value === null || value === '') { this.values[column] = null; return; }
    const read = check(value);
    if (read === undefined) this.report(this.path + name, wanted);
    else this.values[column] = read;
  }
  text(name: string, max: number, column = name) {
    this.take(name, column, value => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim().slice(0, max) || undefined : undefined), 'must be text');
    return this;
  }
  email(name: string) {
    this.take(name, name, value => (typeof value === 'string' && value.length <= 254 && EMAIL.test(value.trim()) ? value.trim().toLowerCase() : undefined), 'must be an email address');
    return this;
  }
  link(name: string) {
    // Only web addresses: these become links in the admin.
    this.take(name, name, value => (typeof value === 'string' && value.length <= 500 && /^https?:\/\/[^\s"'<>]+$/i.test(value) ? value : undefined), 'must be a web address starting with https://');
    return this;
  }
  date(name: string) {
    this.take(name, name, value => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? undefined : date;
    }, 'must be a date such as 2026-12-30 or 2026-12-30T09:00:00Z');
    return this;
  }
  whole(name: string, negative = false) {
    this.take(name, name, value => (Number.isSafeInteger(value) && Math.abs(value as number) <= 2_000_000_000 && (negative || (value as number) >= 0) ? (value as number) : undefined), `must be a whole number in pence${negative ? '' : ', 0 or more'} (£12.50 is 1250)`);
    return this;
  }
  oneOf(name: string, options: readonly string[]) {
    this.take(name, name, value => (options.includes(value as string) ? (value as string) : undefined), `must be one of: ${options.join(', ')}`);
    return this;
  }
  currency() {
    this.take('currency', 'currency', value => (typeof value === 'string' && /^[a-z]{3}$/i.test(value) ? value.toUpperCase() : undefined), 'must be a three-letter code such as GBP');
    return this;
  }
}

const idOf = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const goodId = (id: string) => id.length > 0 && id.length <= 100;

function readList(source: Fields, name: 'users' | 'invoices', max: number, report: (field: string, message: string) => void, read: (reader: Reader, item: Fields, path: string) => void) {
  const list = source[name];
  if (list === undefined) return null;
  if (!Array.isArray(list) || list.length > max) { report(name, `must be a list of up to ${max}`); return []; }
  const found = new Map<string, Values & { external_id: string }>();
  list.forEach((item: unknown, index) => {
    const path = `${name}[${index}].`;
    const id = isObject(item) ? idOf(item.id) : '';
    if (!isObject(item) || !goodId(id)) { report(`${path}id`, 'is needed: your own id for it, up to 100 characters'); return; }
    const reader = new Reader(item, report, path);
    read(reader, item, path);
    found.set(id, { ...reader.values, external_id: id });
  });
  return [...found.values()];
}

/** Checks one account. Anything wrong with it is reported and the whole account is skipped, never half saved. */
export function readAccount(source: unknown, index: number): { account: ReadAccount | null; problems: AccountProblem[] } {
  const problems: AccountProblem[] = [];
  const id = isObject(source) ? idOf(source.id) : '';
  const report = (field: string, message: string) => { problems.push({ account: id || `accounts[${index}]`, field, message }); };
  if (!isObject(source) || !goodId(id)) {
    report('id', 'is needed: your own id for the account, up to 100 characters');
    return { account: null, problems };
  }
  const reader = new Reader(source, report)
    .text('name', 160).email('email').text('phone', 40).oneOf('status', accountStatuses)
    .text('plan', 80).oneOf('billing', accountBilling).whole('amount').currency().whole('balance', true)
    .date('next_payment_at').date('trial_ends_at').date('cancelled_at').date('signed_up_at').link('admin_url');
  for (const field of ['name', 'status', 'currency'] as const) if (reader.values[field] === null) report(field, 'can’t be empty');
  const users = readList(source, 'users', MAX_USERS, report, item => { item.text('name', 120).email('email').text('role', 40).date('last_seen_at'); });
  const invoices = readList(source, 'invoices', MAX_INVOICES, report, (item, sent, path) => {
    item.text('description', 200).whole('amount').currency().oneOf('status', appInvoiceStatuses).date('issued_at').date('paid_at').link('url');
    for (const field of ['amount', 'status', 'issued_at']) if (sent[field] === undefined || sent[field] === null) report(path + field, 'is needed');
  }) ?? [];
  return { account: problems.length ? null : { id, values: reader.values, users, invoices }, problems };
}

// --- Saving ------------------------------------------------------------------------------------------

// Column names come from the fixed lists above, never from the request.
async function upsert(connection: PoolConnection, table: string, keys: Values, values: Values): Promise<void> {
  const all = { ...keys, ...values };
  const names = Object.keys(all);
  const changing = Object.keys(values);
  await connection.execute(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${changing.length ? changing.map(name => `${name} = VALUES(${name})`).join(', ') : `${names[0]} = ${names[0]}`}`,
    Object.values(all),
  );
}

/** Saves one account. `false` if it's new and came without the name and status a new one needs. */
async function saveAccount(connection: PoolConnection, app: string, account: ReadAccount): Promise<boolean> {
  const find = (lock = '') => connection.execute<Row<{ id: number; currency: string }>[]>(`SELECT id, currency FROM product_accounts WHERE app = ? AND external_id = ?${lock}`, [app, account.id]);
  const values = { ...account.values, synced_at: new Date() };
  let [rows] = await find();
  if (rows[0]) {
    await connection.execute(`UPDATE product_accounts SET ${Object.keys(values).map(name => `${name} = ?`).join(', ')} WHERE id = ?`, [...Object.values(values), rows[0].id]);
  } else {
    if (!account.values.name || !account.values.status) return false;
    await upsert(connection, 'product_accounts', { app, external_id: account.id }, values);
  }
  // A locking read also sees a row that another request made a moment ago, which a plain one wouldn't.
  [rows] = await find(' FOR UPDATE');
  const { id, currency } = rows[0];
  if (account.users) {
    // The list sent is the whole list: people who are no longer in it have left.
    await connection.query(`DELETE FROM product_account_users WHERE account_id = ?${account.users.length ? ' AND external_id NOT IN (?)' : ''}`, account.users.length ? [id, account.users.map(user => user.external_id)] : [id]);
    for (const { external_id, ...values } of account.users) await upsert(connection, 'product_account_users', { account_id: id, external_id }, values);
  }
  for (const { external_id, ...values } of account.invoices) await upsert(connection, 'product_invoices', { account_id: id, external_id }, { ...values, currency: values.currency ?? currency });
  return true;
}

/** Adds or updates accounts, each on its own, so one bad account doesn't hold back the rest. */
export async function saveAccounts(app: string, sent: unknown[]): Promise<{ saved: number; problems: AccountProblem[] }> {
  const problems: AccountProblem[] = [];
  let saved = 0;
  const connection = await db().getConnection();
  try {
    for (const [index, source] of sent.entries()) {
      const read = readAccount(source, index);
      problems.push(...read.problems);
      if (!read.account) continue;
      await connection.beginTransaction();
      try {
        const ok = await saveAccount(connection, app, read.account);
        await connection.commit();
        if (ok) saved += 1;
        else problems.push({ account: read.account.id, field: 'name, status', message: 'are both needed the first time an account is sent' });
      } catch (error) {
        await connection.rollback();
        throw error;
      }
    }
  } finally {
    connection.release();
  }
  return { saved, problems };
}

/** Removes an account with its people and invoices. */
export async function deleteAccount(app: string, externalId: string): Promise<boolean> {
  const [result] = await db().execute<ResultSetHeader>('DELETE FROM product_accounts WHERE app = ? AND external_id = ?', [app, externalId]);
  return result.affectedRows === 1;
}

// --- Showing it in the admin ---------------------------------------------------------------------------

export type ProductAccount = {
  id: number; app: string; external_id: string; name: string; email: string | null; phone: string | null; status: AccountStatus; plan: string | null; billing: AccountBilling | null;
  amount: number | null; currency: string; balance: number | null; next_payment_at: Date | null; trial_ends_at: Date | null; cancelled_at: Date | null; signed_up_at: Date | null;
  admin_url: string | null; synced_at: Date; created_at: Date;
};
export type AccountUser = { id: number; name: string | null; email: string | null; role: string | null; last_seen_at: Date | null };
export type AccountInvoice = { id: number; external_id: string; description: string | null; amount: number; currency: string; status: AppInvoiceStatus; issued_at: Date; paid_at: Date | null; url: string | null };
export type Money = { currency: string; amount: number };
export type AppSummary = { app: string; total: number; byStatus: Record<AccountStatus, number>; paid30: Money[]; lastSync: Date | null };

/** For each product: how many accounts in each state, what they paid in the last 30 days, and when it last sent anything. */
export async function appSummaries(): Promise<Map<string, AppSummary>> {
  const [apps, [states], [paid]] = await Promise.all([
    listApps(),
    db().query<Row<{ app: string; status: AccountStatus; total: number; last_sync: Date }>[]>('SELECT app, status, COUNT(*) AS total, MAX(synced_at) AS last_sync FROM product_accounts GROUP BY app, status'),
    db().query<Row<{ app: string; currency: string; amount: string }>[]>(
      "SELECT a.app, i.currency, SUM(i.amount) AS amount FROM product_invoices i JOIN product_accounts a ON a.id = i.account_id WHERE i.status = 'paid' AND COALESCE(i.paid_at, i.issued_at) > UTC_TIMESTAMP() - INTERVAL 30 DAY GROUP BY a.app, i.currency ORDER BY amount DESC",
    ),
  ]);
  return new Map(apps.map(({ slug }) => {
    const mine = states.filter(row => row.app === slug);
    const byStatus = Object.fromEntries(accountStatuses.map(status => [status, Number(mine.find(row => row.status === status)?.total ?? 0)])) as Record<AccountStatus, number>;
    return [slug, {
      app: slug,
      total: mine.reduce((sum, row) => sum + Number(row.total), 0),
      byStatus,
      paid30: paid.filter(row => row.app === slug).map(row => ({ currency: row.currency, amount: Number(row.amount) })),
      lastSync: mine.reduce<Date | null>((latest, row) => (!latest || row.last_sync > latest ? row.last_sync : latest), null),
    }];
  }));
}

export async function countProductAccounts(): Promise<Map<string, number>> {
  const [rows] = await db().query<Row<{ app: string; total: number }>[]>('SELECT app, COUNT(*) AS total FROM product_accounts GROUP BY app');
  return new Map(rows.map(row => [row.app, Number(row.total)]));
}

export const ACCOUNTS_PER_PAGE = 50;

export async function listAccounts(app: string, filter: { status: AccountStatus | null; q: string; page: number }): Promise<{ accounts: (ProductAccount & { users: number })[]; total: number }> {
  const where = ['a.app = ?'];
  const params: (string | number)[] = [app];
  if (filter.status) { where.push('a.status = ?'); params.push(filter.status); }
  if (filter.q) {
    const like = `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`;
    where.push('(a.name LIKE ? OR a.email LIKE ? OR EXISTS (SELECT 1 FROM product_account_users u WHERE u.account_id = a.id AND (u.name LIKE ? OR u.email LIKE ?)))');
    params.push(like, like, like, like);
  }
  const clause = where.join(' AND ');
  const [[rows], [count]] = await Promise.all([
    // Late payers first, then the newest.
    db().query<Row<ProductAccount & { users: number }>[]>(
      `SELECT a.*, (SELECT COUNT(*) FROM product_account_users u WHERE u.account_id = a.id) AS users FROM product_accounts a WHERE ${clause}
       ORDER BY a.status = 'past_due' DESC, COALESCE(a.signed_up_at, a.created_at) DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, ACCOUNTS_PER_PAGE, (filter.page - 1) * ACCOUNTS_PER_PAGE],
    ),
    db().query<Row<{ total: number }>[]>(`SELECT COUNT(*) AS total FROM product_accounts a WHERE ${clause}`, params),
  ]);
  return { accounts: rows.map(row => ({ ...row, users: Number(row.users) })), total: Number(count[0].total) };
}

export async function getAccount(app: string, id: number): Promise<{ account: ProductAccount; users: AccountUser[]; invoices: AccountInvoice[] } | null> {
  const [accounts] = await db().execute<Row<ProductAccount>[]>('SELECT * FROM product_accounts WHERE id = ? AND app = ?', [id, app]);
  if (!accounts[0]) return null;
  const [[users], [invoices]] = await Promise.all([
    db().execute<Row<AccountUser>[]>('SELECT id, name, email, role, last_seen_at FROM product_account_users WHERE account_id = ? ORDER BY id', [id]),
    db().execute<Row<AccountInvoice>[]>('SELECT id, external_id, description, amount, currency, status, issued_at, paid_at, url FROM product_invoices WHERE account_id = ? ORDER BY issued_at DESC, id DESC LIMIT 500', [id]),
  ]);
  return { account: accounts[0], users, invoices };
}
