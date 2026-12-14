import { attachStripeIds, completePayment, expireSubscription, recordStripeInvoice } from '@/lib/onboarding';
import { sendPortalInviteEmail } from '@/lib/portal-invite';
import { verifyWebhook } from '@/lib/stripe';

// Stripe → Squaberry. Registered in Stripe as https://squaberry.co.uk/api/stripe/webhook with the
// events below; STRIPE_WEBHOOK_SECRET checks each request really came from Stripe.
//   checkout.session.completed     a payment link was paid: the query moves to Payment done, the
//                                  client, product, invoice and portal owner are created, invite sent
//   invoice.paid / payment_failed  keeps invoices, next payment dates and client status in step
//   customer.subscription.deleted  the product is paused and the client marked expired

type StripeObject = Record<string, unknown>;
const str = (value: unknown) => (typeof value === 'string' ? value : value && typeof value === 'object' && typeof (value as StripeObject).id === 'string' ? ((value as StripeObject).id as string) : null);
const num = (value: unknown) => (typeof value === 'number' ? value : null);

function invoiceSubscription(invoice: StripeObject): string | null {
  // Newer API versions move it under parent.subscription_details.
  const parent = invoice.parent as StripeObject | undefined;
  const details = parent?.subscription_details as StripeObject | undefined;
  return str(invoice.subscription) ?? str(details?.subscription);
}

async function handle(type: string, object: StripeObject): Promise<void> {
  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
    if (object.payment_status !== 'paid' && object.payment_status !== 'no_payment_required') return;
    const metadata = (object.metadata ?? {}) as Record<string, string>;
    const enquiryId = Number(metadata.enquiry_id ?? object.client_reference_id);
    if (!Number.isInteger(enquiryId) || enquiryId <= 0) return;
    const customerId = str(object.customer);
    const subscriptionId = str(object.subscription);
    const result = await completePayment(enquiryId, {
      customerId,
      subscriptionId,
      amountPence: num(object.amount_total),
      invoiceId: str(object.invoice),
    });
    if (!result) return;
    await attachStripeIds(enquiryId, customerId, subscriptionId);
    if (result.isNewOwner && result.ownerId) await sendPortalInviteEmail(result.ownerId, result.clientId, 'Stripe');
    return;
  }

  if (type === 'invoice.paid' || type === 'invoice.payment_failed') {
    const customerId = str(object.customer);
    const invoiceId = str(object.id);
    if (!customerId || !invoiceId) return;
    const lines = ((object.lines as StripeObject | undefined)?.data ?? []) as StripeObject[];
    const periodEnd = num((lines[0]?.period as StripeObject | undefined)?.end);
    const description = (typeof lines[0]?.description === 'string' && lines[0].description) || (typeof object.description === 'string' && object.description) || 'Subscription payment';
    await recordStripeInvoice({
      customerId,
      subscriptionId: invoiceSubscription(object),
      invoiceId,
      amountPence: num(type === 'invoice.paid' ? object.amount_paid : object.amount_due) ?? 0,
      currency: typeof object.currency === 'string' ? object.currency : 'gbp',
      status: type === 'invoice.paid' ? 'paid' : 'failed',
      description,
      pdfUrl: str(object.invoice_pdf) ?? str(object.hosted_invoice_url),
      periodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
    });
    return;
  }

  if (type === 'customer.subscription.deleted') {
    const id = str(object.id);
    if (id) await expireSubscription(id);
  }
}

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (!verifyWebhook(body, request.headers.get('stripe-signature'))) {
    return new Response('Invalid signature', { status: 400 });
  }
  let event: { id?: string; type?: string; livemode?: boolean; data?: { object?: StripeObject } };
  try {
    event = JSON.parse(body);
  } catch {
    return new Response('Invalid body', { status: 400 });
  }
  if (!event.type || !event.data?.object) return new Response('Ignored', { status: 200 });
  try {
    await handle(event.type, event.data.object);
  } catch (error) {
    // A 500 makes Stripe retry the event later (every handler is safe to run twice).
    console.error(`Stripe webhook ${event.type} (${event.id}) failed:`, error instanceof Error ? error.message : error);
    return new Response('Error', { status: 500 });
  }
  return new Response('OK', { status: 200 });
}
