import { apiReply, withApp } from '@/lib/api-v1';
import { saveAccounts } from '@/lib/product-accounts';

// POST /api/v1/accounts: a product adds or updates its customers, with their plan, people and invoices.
// The guide for it is lib/api-guide.ts, shown on the API keys page. Sending the same thing twice is safe.

export const dynamic = 'force-dynamic';

const MAX_ACCOUNTS = 100;
const MAX_BYTES = 900_000; // under nginx's 1 MB

export async function POST(request: Request) {
  return withApp(request, async app => {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BYTES) return apiReply(413, { error: 'That request is too big. Send fewer accounts at a time.' });
    let accounts: unknown;
    try {
      const body: unknown = JSON.parse(text);
      accounts = body && typeof body === 'object' && 'accounts' in body ? body.accounts : undefined;
    } catch {
      return apiReply(400, { error: 'The body isn’t valid JSON.' });
    }
    if (!Array.isArray(accounts) || !accounts.length || accounts.length > MAX_ACCOUNTS) {
      return apiReply(400, { error: `Send { "accounts": [ … ] } with 1 to ${MAX_ACCOUNTS} accounts.` });
    }
    const { saved, problems } = await saveAccounts(app.slug, accounts);
    return apiReply(saved || !problems.length ? 200 : 422, { saved, problems });
  });
}
