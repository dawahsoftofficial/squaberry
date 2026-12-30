import { accountBilling, accountStatuses, appInvoiceStatuses } from './connected-apps';

// How a product connects to app/api/v1. Shown on the API keys page, where "Copy the guide" puts it on the
// clipboard for whoever (or whichever AI) writes the product's side. Keep it in step with lib/product-accounts.ts.

export const API_BASE = 'https://squaberry.co.uk/api/v1';
const options = (list: readonly string[]) => list.map(item => `\`${item}\``).join(', ');

export const apiGuide = `# Send customers and billing to the Squaberry admin

Our products report their customers, plans and payments to the Squaberry admin, where the team can see them. It is one way: nothing is sent back and nothing in the product changes. The Squaberry admin never sees card details.

## Set up

1. In the Squaberry admin, open API keys, make a key for this product and copy it. It is shown once.
2. Put it in the product's server settings as \`SQUABERRY_API_KEY\`. Never put it in the website's front end, an app or git.
3. Check it: \`curl -H "Authorization: Bearer $SQUABERRY_API_KEY" ${API_BASE}/ping\` answers \`{"ok":true,"product":"…"}\`.

## Add or update accounts

\`POST ${API_BASE}/accounts\` with \`Authorization: Bearer <key>\` and \`Content-Type: application/json\`.

\`\`\`json
{
  "accounts": [
    {
      "id": "org_123",
      "name": "Northgate Dental",
      "email": "owner@example.com",
      "status": "active",
      "plan": "Pro",
      "billing": "month",
      "amount": 2900,
      "currency": "GBP",
      "next_payment_at": "2027-01-30",
      "signed_up_at": "2026-11-02T10:15:00Z",
      "users": [
        { "id": "user_9", "name": "Sara Khan", "email": "sara@example.com", "role": "Owner", "last_seen_at": "2026-12-29T18:00:00Z" }
      ],
      "invoices": [
        { "id": "in_456", "description": "Pro, monthly", "amount": 2900, "status": "paid", "issued_at": "2026-12-30", "paid_at": "2026-12-30", "url": "https://…" }
      ]
    }
  ]
}
\`\`\`

An account is whoever pays: a company, organisation or person. Send 1 to 100 accounts at a time, up to 900 KB.

| Field | What it is |
|---|---|
| \`id\` | **Needed.** The product's own id for the account. The same id updates the same account |
| \`name\` | **Needed the first time.** |
| \`status\` | **Needed the first time.** One of ${options(accountStatuses)} |
| \`email\`, \`phone\` | Main contact |
| \`plan\` | The plan's name, as customers see it |
| \`billing\` | One of ${options(accountBilling)}. \`usage\` is pay as you go |
| \`amount\` | Price per month or year in pence: £29.00 is \`2900\` |
| \`currency\` | Three letters. \`GBP\` if left out |
| \`balance\` | For pay as you go: credit left, in pence. Below zero is what they owe |
| \`next_payment_at\`, \`trial_ends_at\`, \`cancelled_at\`, \`signed_up_at\` | Dates, such as \`2026-12-30\` or \`2026-12-30T09:00:00Z\` |
| \`admin_url\` | A link to this account in the product's own admin, if it has one |
| \`users\` | Everyone on the account: \`id\` (needed), \`name\`, \`email\`, \`role\`, \`last_seen_at\` |
| \`invoices\` | Payments to us: \`id\`, \`amount\`, \`status\` and \`issued_at\` (all needed), \`description\`, \`currency\`, \`paid_at\`, \`url\`. Status is one of ${options(appInvoiceStatuses)} |

- A field left out keeps its old value. \`null\` clears it.
- \`users\` replaces the whole list, so send everyone or leave it out. \`invoices\` only adds and updates, so new ones are enough.
- Never send passwords, tokens or card details.

The answer is \`{ "saved": 1, "problems": [] }\`. An account with a mistake is skipped and listed in \`problems\` with the field and the reason; the others are saved. Nothing valid gives 422, a wrong key 401, too many requests 429. After a 429 or a 5xx, send the same request again later: repeats are safe.

## Remove an account

\`DELETE ${API_BASE}/accounts/<id>\` when an account is deleted in the product. It removes its people and invoices too. For a cancelled plan, send \`"status": "cancelled"\` instead.

## When to send

1. **Once at the start:** every existing account with its users and past invoices, in batches of 100.
2. **On every change:** sign-up, plan change, payment, failed payment, cancellation, a user added or removed. Send it after the change is saved, in the background, and never let a failure stop the customer. Payment webhooks (Stripe's, for example) are the best place for billing.
3. **Once a night:** every account again, to fix anything that was missed.

## Helper (Node or TypeScript, server only)

\`\`\`ts
const API = process.env.SQUABERRY_API_URL ?? '${API_BASE}';

export async function reportAccounts(accounts: object[]): Promise<void> {
  const key = process.env.SQUABERRY_API_KEY;
  if (!key) return; // not connected on this machine
  for (let i = 0; i < accounts.length; i += 100) {
    try {
      const response = await fetch(\`\${API}/accounts\`, {
        method: 'POST',
        headers: { Authorization: \`Bearer \${key}\`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ accounts: accounts.slice(i, i + 100) }),
        signal: AbortSignal.timeout(15_000),
      });
      const reply = await response.json().catch(() => null);
      if (!response.ok || reply?.problems?.length) console.error('Squaberry report:', response.status, JSON.stringify(reply));
    } catch (error) {
      console.error('Squaberry report failed:', error instanceof Error ? error.message : error);
    }
  }
}
\`\`\`

## Notes for each product

**Birdly AI:** an account is a customer's workspace. \`billing\` is \`month\` or \`year\`. When a card fails send \`past_due\`, and set \`next_payment_at\` from the subscription's current period end.

**JustEvent:** an account is an organisation (\`organisations.id\`). There is no subscription, so \`billing\` is \`usage\` and \`plan\` is "Pay as you go", or "Credit" once they have bought some. \`balance\` is \`account(orgId).balance\` from \`lib/billing.ts\`. \`status\` is \`free\` until they have used their free tickets, then \`active\`. For \`invoices\`, send each paid \`credit_topups\` row. The ticket fees Stripe takes from orders can go as one invoice a month, such as \`id\` "fees-2026-12". Send what organisers pay us, never what ticket buyers pay them, and no buyer details.
`;
