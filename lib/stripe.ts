import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Stripe over its REST API (no SDK). STRIPE_SECRET_KEY (test keys while building) creates payment
// links; STRIPE_WEBHOOK_SECRET verifies the events Stripe sends to /api/stripe/webhook.

export const stripeConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY?.trim());

async function stripe<T>(path: string, params: URLSearchParams): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set.');
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message || `Stripe answered ${response.status}`);
  return body;
}

export type CheckoutInput = {
  enquiryId: number;
  email: string;
  productName: string;
  packageName: string;
  currency: string;
  /** The plan the client pays on: recurring (month/year) or one-off. */
  plan: { label: string; billing: 'month' | 'year' | 'one_off'; amountPence: number };
  /** Optional one-off setup fee charged with the first payment. */
  setupFeePence?: number | null;
  successUrl: string;
  cancelUrl: string;
};

/** A Stripe Checkout page for this query. The enquiry id travels in metadata to the webhook. */
export async function createCheckoutLink(input: CheckoutInput): Promise<string> {
  const params = new URLSearchParams();
  const recurring = input.plan.billing !== 'one_off';
  params.set('mode', recurring ? 'subscription' : 'payment');
  params.set('customer_email', input.email);
  params.set('success_url', input.successUrl);
  params.set('cancel_url', input.cancelUrl);
  params.set('metadata[enquiry_id]', String(input.enquiryId));
  params.set('client_reference_id', String(input.enquiryId));
  if (recurring) params.set('subscription_data[metadata][enquiry_id]', String(input.enquiryId));
  else params.set('payment_intent_data[metadata][enquiry_id]', String(input.enquiryId));
  let line = 0;
  const item = (name: string, amount: number, interval?: 'month' | 'year') => {
    params.set(`line_items[${line}][quantity]`, '1');
    params.set(`line_items[${line}][price_data][currency]`, input.currency.toLowerCase());
    params.set(`line_items[${line}][price_data][unit_amount]`, String(amount));
    params.set(`line_items[${line}][price_data][product_data][name]`, name);
    if (interval) params.set(`line_items[${line}][price_data][recurring][interval]`, interval);
    line++;
  };
  item(`${input.productName}: ${input.packageName} (${input.plan.label})`, input.plan.amountPence, recurring ? (input.plan.billing as 'month' | 'year') : undefined);
  if (input.setupFeePence) item(`${input.productName}: setup fee`, input.setupFeePence);
  const session = await stripe<{ url: string }>('checkout/sessions', params);
  return session.url;
}

/** Checks a webhook's Stripe-Signature header (HMAC-SHA256 over "timestamp.body", 5-minute tolerance). */
export function verifyWebhook(body: string, header: string | null): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map(part => part.split('=') as [string, string]));
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  const signatures = header.split(',').filter(part => part.startsWith('v1=')).map(part => part.slice(3));
  return signatures.some(sig => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}
