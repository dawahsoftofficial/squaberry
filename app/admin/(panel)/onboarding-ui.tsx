import { stageLabel, type Stage } from '@/lib/onboarding';

// Small shared pieces for the Queries, Products and Clients screens.

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
}

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`stage-badge is-${stage}`}>{stageLabel[stage]}</span>;
}

const doneMessages: Record<string, string> = {
  stage: 'Stage updated.',
  demo: 'Demo link sent.',
  meeting: 'Meeting saved.',
  cancelled: 'Query cancelled.',
  payment: 'Payment link sent.',
  paid: 'Marked as paid. The client, their invoice and portal access are set up.',
  package: 'Package saved.',
  plan: 'Plan added.',
  deleted: 'Deleted.',
  saved: 'Saved.',
  contact: 'Contact added.',
  invite: 'Portal invite sent.',
  removed: 'Contact removed. Their portal sessions have ended.',
  request: 'Request updated.',
  cleared: 'Product setup cleared: its packages, plans and demo login are gone.',
  client_deleted: 'Client deleted, with their products, invoices, portal access and requests.',
};

const errorMessages: Record<string, string> = {
  demo: 'Add a demo address for that product first (Products → the product → Demo login).',
  meeting: 'Choose a date and time for the meeting.',
  plan: 'Choose a plan, or check the plan details.',
  amount: 'This plan has an agreed price: enter the amount to charge.',
  stripe: 'Stripe couldn’t create the payment link. Check STRIPE_SECRET_KEY, or paste a payment link instead.',
  nolink: 'Stripe isn’t set up yet (no STRIPE_SECRET_KEY). Paste a payment link, or mark the query as paid once the money arrives.',
  paid: 'That query couldn’t be marked as paid.',
  url: 'Addresses must start with https:// or http://.',
  package: 'Give the package a name.',
  domain: 'That doesn’t look like a domain (for example donate.charity.org.uk).',
  colours: 'Use up to five colours written like #7C55F7, separated by commas.',
  contact: 'Enter a name and a valid email address.',
  taken: 'That email address already belongs to another client’s portal.',
  confirm_clear: 'Tick the box to confirm before clearing the product’s setup.',
  confirm: 'Tick the box to confirm before deleting the client.',
};

export function Flash({ done, error }: { done?: string; error?: string }) {
  if (error && errorMessages[error]) return <p className="admin-flash is-error" role="alert">{errorMessages[error]}</p>;
  if (done && doneMessages[done]) return <p className="admin-flash" role="status">{doneMessages[done]}</p>;
  return null;
}

export function DbError() {
  return <p className="admin-flash is-error" role="alert">The database couldn’t be reached, or it still needs npm run db:migrate. Check the DB_* settings and try again.</p>;
}
