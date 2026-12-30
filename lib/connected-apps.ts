// Products that run on their own sites and send their customers' plans and payments to this admin
// (app/api/v1). These two are ours and always listed; others are added when a key is made for them
// (connected_products, lib/app-registry.ts, which has the full list). No server-only code here, so client
// components can use the names.

export type ConnectedApp = { slug: string; name: string; url: string; customers: string; builtIn: boolean };

export const builtInApps: ConnectedApp[] = [
  { slug: 'birdly-ai', name: 'Birdly AI', url: 'https://birdlyai.app', customers: 'Customers', builtIn: true },
  { slug: 'justevent', name: 'JustEvent', url: 'https://justevent.co.uk', customers: 'Organisers', builtIn: true },
];

/** What the pop-up sends when the product isn't on the list yet. */
export const OTHER_PRODUCT = 'other';

export const accountStatuses = ['free', 'trial', 'active', 'past_due', 'paused', 'cancelled'] as const;
export type AccountStatus = (typeof accountStatuses)[number];
export const accountStatusLabel: Record<AccountStatus, string> = { free: 'Free', trial: 'Trial', active: 'Active', past_due: 'Payment due', paused: 'Paused', cancelled: 'Cancelled' };

export const accountBilling = ['month', 'year', 'one_off', 'usage'] as const;
export type AccountBilling = (typeof accountBilling)[number];

export const appInvoiceStatuses = ['paid', 'open', 'failed', 'void', 'refunded'] as const;
export type AppInvoiceStatus = (typeof appInvoiceStatuses)[number];
