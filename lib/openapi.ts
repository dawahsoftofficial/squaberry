import { accountBilling, accountStatuses, appInvoiceStatuses } from './connected-apps';

// The API our products use, described once in OpenAPI 3.1. The documentation page, the downloadable file
// (/admin/api-keys/openapi.json) and the field tables in the guide are all made from this, so a change to
// app/api/v1 or lib/product-accounts.ts only needs describing here.

export const API_BASE = 'https://squaberry.co.uk/api/v1';

export type ApiSchema = {
  type: 'string' | 'integer' | 'boolean' | 'object' | 'array';
  title?: string;
  description?: string;
  format?: string;
  enum?: readonly string[];
  minimum?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  default?: string;
  examples?: unknown[];
  required?: readonly string[];
  properties?: Record<string, ApiSchema>;
  items?: ApiSchema;
};
export type ApiResponse = { description: string; example: unknown };
export type ApiOperation = {
  id: string;
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  summary: string;
  description: string;
  parameters?: { name: string; description: string; example: string }[];
  body?: { schema: ApiSchema; example: unknown };
  responses: Record<string, ApiResponse>;
};

const id = (what: string): ApiSchema => ({ type: 'string', maxLength: 100, description: `Your own id for ${what}. A number is fine too.` });
const date = (description: string, example: string): ApiSchema => ({ type: 'string', format: 'date or date-time', description, examples: [example] });
const pence = (description: string, example: number): ApiSchema => ({ type: 'integer', minimum: 0, description, examples: [example] });

export const userSchema: ApiSchema = {
  type: 'object', title: 'User', description: 'Someone who can sign in to the account.', required: ['id'],
  properties: {
    id: id('this person'),
    name: { type: 'string', maxLength: 120, examples: ['Sara Khan'] },
    email: { type: 'string', format: 'email', examples: ['sara@example.com'] },
    role: { type: 'string', maxLength: 40, description: 'Their role, in your product’s words.', examples: ['Owner'] },
    last_seen_at: date('When they last used the product.', '2026-12-29T18:00:00Z'),
  },
};

export const invoiceSchema: ApiSchema = {
  type: 'object', title: 'Invoice', description: 'A payment to the business that runs the product.', required: ['id', 'amount', 'status', 'issued_at'],
  properties: {
    id: id('this invoice or payment'),
    description: { type: 'string', maxLength: 200, description: 'What it was for.', examples: ['Pro, monthly'] },
    amount: pence('The amount in pence: £29.00 is 2900.', 2900),
    currency: { type: 'string', description: 'Three letters. The account’s currency if left out.', examples: ['GBP'] },
    status: { type: 'string', enum: appInvoiceStatuses },
    issued_at: date('When it was made.', '2026-12-30'),
    paid_at: date('When it was paid.', '2026-12-30'),
    url: { type: 'string', format: 'uri', description: 'A link to the invoice or receipt.', examples: ['https://example.com/invoices/456'] },
  },
};

export const accountSchema: ApiSchema = {
  type: 'object', title: 'Account', description: 'Whoever pays: a company, an organisation or a person.', required: ['id'],
  properties: {
    id: { ...id('the account'), description: 'Your own id for the account. Sending the same id again updates the same account.' },
    name: { type: 'string', maxLength: 160, description: 'Needed the first time you send an account.', examples: ['Northgate Dental'] },
    status: { type: 'string', enum: accountStatuses, description: 'Needed the first time you send an account.' },
    email: { type: 'string', format: 'email', description: 'The main contact.', examples: ['owner@example.com'] },
    phone: { type: 'string', maxLength: 40, examples: ['020 7946 0000'] },
    plan: { type: 'string', maxLength: 80, description: 'The plan’s name, as customers see it.', examples: ['Pro'] },
    billing: { type: 'string', enum: accountBilling, description: 'How they pay. “usage” is pay as you go.' },
    amount: pence('The price per month or year in pence: £29.00 is 2900.', 2900),
    currency: { type: 'string', description: 'Three letters.', default: 'GBP', examples: ['GBP'] },
    balance: { type: 'integer', description: 'For pay as you go: credit left, in pence. Below zero is what they owe.', examples: [8640] },
    next_payment_at: date('When the next payment is due.', '2027-01-30'),
    trial_ends_at: date('When their trial ends.', '2027-01-05'),
    cancelled_at: date('When they cancelled.', '2026-12-30'),
    signed_up_at: date('When they joined.', '2026-11-02T10:15:00Z'),
    admin_url: { type: 'string', format: 'uri', description: 'A link to this account in your product’s own admin.', examples: ['https://example.com/admin/accounts/123'] },
    users: { type: 'array', maxItems: 500, description: 'Everyone on the account. This replaces the whole list, so send everyone or leave it out.', items: userSchema },
    invoices: { type: 'array', maxItems: 500, description: 'Payments to add or update. Older ones stay, so new ones are enough.', items: invoiceSchema },
  },
};

const unauthorised: ApiResponse = { description: 'The key is missing, wrong or switched off.', example: { error: 'That API key is missing, wrong or switched off. Send it as "Authorization: Bearer <key>".' } };
const busy: ApiResponse = { description: 'More than 3,000 requests in an hour with this key. Try again later.', example: { error: 'Too many requests this hour. Try again later, and send several accounts in one request.' } };
const broken: ApiResponse = { description: 'Something failed on our side. Send the same request again.', example: { error: 'Something went wrong here. Nothing is lost: send the same request again.' } };

export const operations: ApiOperation[] = [
  {
    id: 'ping', method: 'GET', path: '/ping', summary: 'Check a key',
    description: 'Says which product a key belongs to. It changes nothing, so it’s the first thing to try.',
    responses: { 200: { description: 'The key works.', example: { ok: true, product: 'Birdly AI' } }, 401: unauthorised, 429: busy, 500: broken },
  },
  {
    id: 'save-accounts', method: 'POST', path: '/accounts', summary: 'Add or update accounts',
    description: 'Sends 1 to 100 accounts, up to 900 KB in all. A field you leave out keeps its old value, and null clears it. Each account is saved on its own: one with a mistake is skipped and listed in “problems”, and the rest are saved. Sending the same thing twice is safe.',
    body: {
      schema: { type: 'object', required: ['accounts'], properties: { accounts: { type: 'array', minItems: 1, maxItems: 100, items: accountSchema } } },
      example: {
        accounts: [{
          id: 'org_123', name: 'Northgate Dental', email: 'owner@example.com', status: 'active', plan: 'Pro', billing: 'month', amount: 2900, currency: 'GBP',
          next_payment_at: '2027-01-30', signed_up_at: '2026-11-02T10:15:00Z',
          users: [{ id: 'user_9', name: 'Sara Khan', email: 'sara@example.com', role: 'Owner', last_seen_at: '2026-12-29T18:00:00Z' }],
          invoices: [{ id: 'in_456', description: 'Pro, monthly', amount: 2900, status: 'paid', issued_at: '2026-12-30', paid_at: '2026-12-30' }],
        }],
      },
    },
    responses: {
      200: { description: 'At least one account was saved. Check “problems” for any that weren’t.', example: { saved: 1, problems: [] } },
      400: { description: 'The body isn’t JSON, or isn’t a list of 1 to 100 accounts.', example: { error: 'Send { "accounts": [ … ] } with 1 to 100 accounts.' } },
      401: unauthorised,
      413: { description: 'The request is over 900 KB.', example: { error: 'That request is too big. Send fewer accounts at a time.' } },
      422: { description: 'Nothing was saved: every account has a mistake.', example: { saved: 0, problems: [{ account: 'org_123', field: 'amount', message: 'must be a whole number in pence, 0 or more (£12.50 is 1250)' }] } },
      429: busy, 500: broken,
    },
  },
  {
    id: 'delete-account', method: 'DELETE', path: '/accounts/{id}', summary: 'Remove an account',
    description: 'Removes an account that no longer exists in your product, with its people and invoices. For a cancelled plan, send the account again with status “cancelled” instead.',
    parameters: [{ name: 'id', description: 'Your own id for the account.', example: 'org_123' }],
    responses: { 200: { description: 'Done. “deleted” is false if there was no such account.', example: { deleted: true } }, 401: unauthorised, 429: busy, 500: broken },
  },
];

/** The whole API as an OpenAPI 3.1 document, for Swagger, Postman and code generators. */
export function openApiDocument() {
  const names = new Map<ApiSchema, string>([[accountSchema, 'Account'], [userSchema, 'User'], [invoiceSchema, 'Invoice']]);
  const write = (schema: ApiSchema, top = false): Record<string, unknown> => {
    const name = names.get(schema);
    if (name && !top) return { $ref: `#/components/schemas/${name}` };
    const { properties, items, format, ...rest } = schema;
    return {
      ...rest,
      // "date or date-time" is for people; OpenAPI has no format for either.
      ...(format && format !== 'date or date-time' ? { format } : {}),
      ...(properties ? { properties: Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, write(value)])) } : {}),
      ...(items ? { items: write(items) } : {}),
    };
  };
  const paths: Record<string, Record<string, unknown>> = {};
  for (const operation of operations) {
    (paths[operation.path] ??= {})[operation.method.toLowerCase()] = {
      operationId: operation.id,
      summary: operation.summary,
      description: operation.description,
      ...(operation.parameters ? { parameters: operation.parameters.map(({ name, description, example }) => ({ name, in: 'path', required: true, description, schema: { type: 'string' }, example })) } : {}),
      ...(operation.body ? { requestBody: { required: true, content: { 'application/json': { schema: write(operation.body.schema), example: operation.body.example } } } } : {}),
      responses: Object.fromEntries(Object.entries(operation.responses).map(([status, response]) => [status, { description: response.description, content: { 'application/json': { example: response.example } } }])),
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Squaberry products API', version: '1.0.0', description: 'Products report their customers, plans and payments to the Squaberry admin. One way: nothing is sent back. Call it from a server only, never a website’s front end.' },
    servers: [{ url: API_BASE }],
    security: [{ apiKey: [] }],
    paths,
    components: {
      securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: 'The product’s key, made on the API keys page.' } },
      schemas: Object.fromEntries([...names].map(([schema, name]) => [name, write(schema, true)])),
    },
  };
}
