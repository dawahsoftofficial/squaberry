// Our own products that run on their own sites and send their customers' plans and payments to this admin
// (app/api/v1). To connect another one, add it here, then make it a key on the API keys page. No
// server-only code, so client components can use the names.

export const connectedApps = [
  { slug: 'birdly-ai', name: 'Birdly AI', url: 'https://birdlyai.app', customers: 'Customers' },
  { slug: 'justevent', name: 'JustEvent', url: 'https://justevent.co.uk', customers: 'Organisers' },
] as const;

export type ConnectedApp = (typeof connectedApps)[number];
export type AppSlug = ConnectedApp['slug'];
export const getApp = (slug: string): ConnectedApp | undefined => connectedApps.find(app => app.slug === slug);

export const accountStatuses = ['free', 'trial', 'active', 'past_due', 'paused', 'cancelled'] as const;
export type AccountStatus = (typeof accountStatuses)[number];
export const accountStatusLabel: Record<AccountStatus, string> = { free: 'Free', trial: 'Trial', active: 'Active', past_due: 'Payment due', paused: 'Paused', cancelled: 'Cancelled' };

export const accountBilling = ['month', 'year', 'one_off', 'usage'] as const;
export type AccountBilling = (typeof accountBilling)[number];

export const appInvoiceStatuses = ['paid', 'open', 'failed', 'void', 'refunded'] as const;
export type AppInvoiceStatus = (typeof appInvoiceStatuses)[number];
