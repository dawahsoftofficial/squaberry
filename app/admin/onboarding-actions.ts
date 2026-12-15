'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { londonToUtc, meetingTime, money, price } from './(panel)/money';
import { requireAdmin } from '@/lib/auth';
import { sendCustomerEmail } from '@/lib/mail';
import {
  addPlan,
  addPortalUser,
  answerRequest,
  cancelQuery,
  clearProductSetup,
  completePayment,
  deleteClient,
  deletePackage,
  deletePlan,
  getPlan,
  getProductSettings,
  getQuery,
  isStage,
  listPortalUsers,
  logActivity,
  recordDemoSent,
  recordMeeting,
  recordPaymentLink,
  removePortalUser,
  saveDemoSettings,
  savePackage,
  setDomainVerified,
  setStage,
  updateClient,
  updateClientProduct,
  type Plan,
} from '@/lib/onboarding';
import { getProduct, productName, products } from '@/lib/products';
import { sendPortalInviteEmail } from '@/lib/portal-invite';
import { open, seal } from '@/lib/secret-box';
import { createCheckoutLink, stripeConfigured } from '@/lib/stripe';

// Admin actions for product onboarding (Queries, Products, Clients). Like every admin action, each one
// calls requireAdmin() itself.

const SITE_URL = (process.env.SITE_URL || 'https://squaberry.co.uk').replace(/\/+$/, '');
const text = (formData: FormData, key: string, max: number) => String(formData.get(key) ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const line = (formData: FormData, key: string, max: number) => text(formData, key, max).replace(/\s+/g, ' ');
const id = (formData: FormData, key = 'id') => {
  const value = Number(formData.get(key));
  return Number.isInteger(value) && value > 0 ? value : 0;
};
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';
const httpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};
/** Pounds as typed ("149", "149.50", "£1,290") → pence. */
const pence = (value: string) => {
  const cleaned = value.replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
};

/** Where to go back to after an action (only admin paths). */
const back = (formData: FormData, fallback: string) => {
  const target = String(formData.get('back') ?? '');
  return target.startsWith('/admin/') ? target : fallback;
};
const withFlag = (path: string, flag: string) => `${path}${path.includes('?') ? '&' : '?'}${flag}`;

// --- Queries ---------------------------------------------------------------------------------

export async function moveQueryStage(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const stage = formData.get('stage');
  if (!queryId || !isStage(stage) || stage === 'cancelled' || stage === 'payment_done') redirect('/admin/queries');
  await setStage(queryId, stage);
  revalidatePath('/admin', 'layout');
  redirect(withFlag(back(formData, `/admin/queries/${queryId}`), 'done=stage'));
}

export async function sendDemoEmail(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const query = await getQuery(queryId);
  if (!query) redirect('/admin/queries');
  const slug = line(formData, 'product', 60) || query.product;
  const product = getProduct(slug);
  const settings = await getProductSettings(slug);
  const target = back(formData, `/admin/queries/${queryId}`);
  if (!product || !settings?.demo_url) redirect(withFlag(target, 'error=demo'));
  const password = open(settings.demo_password_enc);
  await sendCustomerEmail({
    to: { name: query.name, email: query.email },
    subject: `Your ${product.name} demo`,
    heading: `Try ${product.name} for yourself`,
    paragraphs: [
      `Hi ${firstName(query.name)},`,
      `As promised, here’s a demo of ${product.name}. It’s set up with sample data, so feel free to click around and try things out.`,
      'Reply to this email with any questions, or if you’d like us to walk you through it on a call.',
    ],
    details: [
      ['Demo address', settings.demo_url],
      ...(settings.demo_email ? [['Email', settings.demo_email] as [string, string]] : []),
      ...(password ? [['Password', password] as [string, string]] : []),
    ],
    button: { label: 'Open the demo', url: settings.demo_url },
    fine: 'This is a shared demo account with sample data only. Please don’t enter real personal details in it.',
  });
  await recordDemoSent(queryId, slug);
  if (query.stage === 'unread') await setStage(queryId, 'contacted', 'demo link sent');
  revalidatePath('/admin', 'layout');
  redirect(withFlag(target, 'done=demo'));
}

export async function bookMeeting(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const query = await getQuery(queryId);
  if (!query) redirect('/admin/queries');
  const at = londonToUtc(line(formData, 'date', 10), line(formData, 'time', 5));
  if (!at) redirect(`/admin/queries/${queryId}?error=meeting`);
  const notes = text(formData, 'notes', 1000) || null;
  await recordMeeting(queryId, at, notes);
  if (formData.get('notify') === 'on') {
    await sendCustomerEmail({
      to: { name: query.name, email: query.email },
      subject: `Our call about ${productName(query.product)}`,
      heading: 'Your call is booked',
      paragraphs: [`Hi ${firstName(query.name)},`, `Thanks for making time to talk about ${productName(query.product)}. Here are the details:`],
      details: [['When', `${meetingTime(at)} (UK time)`], ...(notes ? [['Notes', notes] as [string, string]] : [])],
      fine: 'Need a different time? Just reply to this email.',
    });
  }
  revalidatePath('/admin', 'layout');
  redirect(`/admin/queries/${queryId}?done=meeting`);
}

export async function cancelQueryAction(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const reason = line(formData, 'reason', 300) || 'No reason given';
  if (!queryId) redirect('/admin/queries');
  await cancelQuery(queryId, reason);
  revalidatePath('/admin', 'layout');
  redirect(`/admin/queries/${queryId}?done=cancelled`);
}

export async function sendPaymentLink(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const query = await getQuery(queryId);
  if (!query) redirect('/admin/queries');
  const planId = id(formData, 'plan');
  const plan = planId ? await getPlan(planId) : null;
  const custom = pence(line(formData, 'amount', 20));
  const setupId = id(formData, 'setup');
  const setup = setupId ? await getPlan(setupId) : null;
  const manualUrl = httpUrl(line(formData, 'url', 500));
  const product = productName(query.product);
  if (!plan) redirect(`/admin/queries/${queryId}?error=plan`);
  const amount = plan.amount_pence ?? custom;
  if (!amount) redirect(`/admin/queries/${queryId}?error=amount`);
  const setupFee = setup && setup.package_id === plan.package_id && setup.billing === 'one_off' && setup.id !== plan.id ? setup.amount_pence : null;

  let url = manualUrl;
  if (!url && stripeConfigured()) {
    try {
      url = await createCheckoutLink({
        enquiryId: queryId,
        email: query.email,
        productName: product,
        packageName: plan.package_name,
        currency: plan.currency,
        plan: { label: plan.label, billing: plan.billing, amountPence: amount },
        setupFeePence: setupFee,
        successUrl: `${SITE_URL}/products/${query.product}?paid=1`,
        cancelUrl: `${SITE_URL}/products/${query.product}`,
      });
    } catch (error) {
      console.error('Stripe payment link could not be created:', error instanceof Error ? error.message : error);
      redirect(`/admin/queries/${queryId}?error=stripe`);
    }
  }
  if (!url) redirect(`/admin/queries/${queryId}?error=nolink`);

  await sendCustomerEmail({
    to: { name: query.name, email: query.email },
    subject: `Your ${product} payment link`,
    heading: 'Ready when you are',
    paragraphs: [`Hi ${firstName(query.name)},`, `Thanks for choosing ${product}. Here’s your secure payment link. As soon as it’s paid, we’ll send you access to your Squaberry account.`],
    details: [
      ['Package', `${plan.package_name} (${plan.label})`],
      ['Price', price(amount, plan.billing, plan.currency)],
      ...(setupFee ? [['Setup fee', `${money(setupFee, plan.currency)} one-off`] as [string, string]] : []),
    ],
    button: { label: 'Pay securely', url },
    fine: 'The link opens Stripe’s secure checkout. Questions about the price? Just reply to this email.',
  });
  await recordPaymentLink(queryId, plan.id, amount + (setupFee ?? 0), url);
  if (query.stage !== 'in_progress') await setStage(queryId, 'in_progress', 'payment link sent');
  revalidatePath('/admin', 'layout');
  redirect(`/admin/queries/${queryId}?done=payment`);
}

const invite = (userId: number, clientId: number) => sendPortalInviteEmail(userId, clientId);

/** Payment received outside Stripe (or before the webhook is set up): same steps as the webhook. */
export async function markPaid(formData: FormData): Promise<void> {
  await requireAdmin('queries');
  const queryId = id(formData);
  const result = await completePayment(queryId);
  if (!result) redirect(`/admin/queries/${queryId}?error=paid`);
  if (result.isNewOwner && result.ownerId) await invite(result.ownerId, result.clientId);
  revalidatePath('/admin', 'layout');
  redirect(`/admin/queries/${queryId}?done=paid`);
}

// --- Products --------------------------------------------------------------------------------

const productSlug = (formData: FormData) => {
  const slug = line(formData, 'product', 60);
  return products.some(item => item.slug === slug) ? slug : null;
};

export async function saveDemo(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  if (!slug) redirect('/admin/products');
  const rawUrl = line(formData, 'demo_url', 500);
  const url = rawUrl ? httpUrl(rawUrl) : null;
  if (rawUrl && !url) redirect(`/admin/products/${slug}?error=url`);
  const email = line(formData, 'demo_email', 160) || null;
  const password = text(formData, 'demo_password', 200);
  await saveDemoSettings(slug, url, email, password ? seal(password) : null);
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products/${slug}?done=demo`);
}

export async function savePackageAction(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  const name = line(formData, 'name', 80);
  if (!slug) redirect('/admin/products');
  if (!name) redirect(`/admin/products/${slug}?error=package`);
  const status = (['active', 'quote', 'hidden'] as const).find(value => value === formData.get('status')) ?? 'active';
  await savePackage({
    id: id(formData) || null,
    productSlug: slug,
    name,
    description: line(formData, 'description', 300) || null,
    features: text(formData, 'features', 2000) || null,
    status,
  });
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products/${slug}?done=package`);
}

// The delete icon on the Products page: clears that product's packages, plans and demo login.
export async function clearProductAction(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  if (!slug) redirect('/admin/products');
  if (formData.get('confirm') !== 'yes') redirect('/admin/products?error=confirm_clear');
  await clearProductSetup(slug);
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products?done=cleared&product=${slug}`);
}

export async function deletePackageAction(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  const packageId = id(formData);
  if (slug && packageId) await deletePackage(packageId);
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products/${slug ?? ''}?done=deleted`);
}

export async function addPlanAction(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  const packageId = id(formData, 'package');
  const label = line(formData, 'label', 60);
  const billing = (['month', 'year', 'one_off'] as Plan['billing'][]).find(value => value === formData.get('billing')) ?? 'month';
  const raw = line(formData, 'amount', 20);
  const amount = raw ? pence(raw) : null;
  if (!slug || !packageId) redirect('/admin/products');
  if (!label || (raw && amount === null)) redirect(`/admin/products/${slug}?error=plan`);
  await addPlan(packageId, label, billing, amount);
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products/${slug}?done=plan`);
}

export async function deletePlanAction(formData: FormData): Promise<void> {
  await requireAdmin('products');
  const slug = productSlug(formData);
  const planId = id(formData);
  if (planId) await deletePlan(planId);
  revalidatePath('/admin/products', 'layout');
  redirect(`/admin/products/${slug ?? ''}?done=deleted`);
}

// --- Clients ---------------------------------------------------------------------------------

export async function saveClientProduct(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const productId = id(formData);
  if (!clientId || !productId) redirect('/admin/clients');
  const tab = line(formData, 'tab', 20) || 'overview';
  const fields: Parameters<typeof updateClientProduct>[2] = {};
  if (formData.has('stage')) {
    const stage = (['payment', 'training', 'live', 'paused'] as const).find(value => value === formData.get('stage'));
    if (stage) fields.stage = stage;
  }
  for (const key of ['live_url', 'admin_url', 'logo_url'] as const) {
    if (!formData.has(key)) continue;
    const raw = line(formData, key, 500);
    const url = raw ? httpUrl(raw) : null;
    if (raw && !url) redirect(`/admin/clients/${clientId}?tab=${tab}&error=url`);
    fields[key] = url;
  }
  if (formData.has('next_step')) fields.next_step = line(formData, 'next_step', 160) || null;
  if (formData.has('next_step_date')) {
    const date = line(formData, 'next_step_date', 10);
    fields.next_step_at = date ? londonToUtc(date, line(formData, 'next_step_time', 5) || '10:00') : null;
  }
  if (formData.has('next_payment_at')) {
    const date = line(formData, 'next_payment_at', 10);
    fields.next_payment_at = date ? new Date(`${date}T00:00:00Z`) : null;
  }
  if (formData.has('custom_domain')) {
    const domain = line(formData, 'custom_domain', 253).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (domain && !/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) redirect(`/admin/clients/${clientId}?tab=${tab}&error=domain`);
    fields.custom_domain = domain || null;
  }
  if (formData.has('theme_colours')) {
    const colours = line(formData, 'theme_colours', 120).split(/[\s,]+/).filter(Boolean);
    if (colours.some(colour => !/^#[0-9a-f]{6}$/i.test(colour)) || colours.length > 5) redirect(`/admin/clients/${clientId}?tab=${tab}&error=colours`);
    fields.theme_colours = colours.join(',') || null;
  }
  await updateClientProduct(clientId, productId, fields);
  await logActivity({ clientId, action: 'client_product_saved', detail: Object.keys(fields).join(', ') });
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=${tab}&done=saved`);
}

export async function setDomainVerifiedAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const productId = id(formData);
  if (!clientId || !productId) redirect('/admin/clients');
  await setDomainVerified(clientId, productId, formData.get('verified') === 'yes');
  await logActivity({ clientId, action: 'domain', detail: formData.get('verified') === 'yes' ? 'verified' : 'not verified' });
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=instance&done=saved`);
}

export async function saveClientAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  if (!clientId) redirect('/admin/clients');
  const tab = line(formData, 'tab', 20) || 'overview';
  const fields: Parameters<typeof updateClient>[1] = {};
  if (formData.has('organisation')) {
    const organisation = line(formData, 'organisation', 160);
    if (organisation) fields.organisation = organisation;
  }
  if (formData.has('status')) {
    const status = (['active', 'expired'] as const).find(value => value === formData.get('status'));
    if (status) fields.status = status;
  }
  if (formData.has('notes')) fields.notes = text(formData, 'notes', 5000) || null;
  await updateClient(clientId, fields);
  await logActivity({ clientId, action: 'client_saved', detail: Object.keys(fields).join(', ') });
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=${tab}&done=saved`);
}

// Deleting a client needs the confirm box ticked, and the original query keeps a note of it.
export async function deleteClientAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  if (!clientId) redirect('/admin/clients');
  if (formData.get('confirm') !== 'yes') redirect(`/admin/clients/${clientId}?tab=overview&error=confirm`);
  const deleted = await deleteClient(clientId);
  if (deleted?.enquiryId) await logActivity({ enquiryId: deleted.enquiryId, action: 'client_deleted', detail: deleted.organisation });
  revalidatePath('/admin/clients', 'layout');
  revalidatePath('/admin/queries', 'layout');
  redirect('/admin/clients?done=client_deleted');
}

export async function addPortalUserAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const name = line(formData, 'name', 120);
  const email = line(formData, 'email', 254).toLowerCase();
  if (!clientId) redirect('/admin/clients');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) redirect(`/admin/clients/${clientId}?tab=contacts&error=contact`);
  const users = await listPortalUsers(clientId);
  const userId = await addPortalUser(clientId, name, email, null, users.length ? 'member' : 'owner');
  if (!userId) redirect(`/admin/clients/${clientId}?tab=contacts&error=taken`);
  if (formData.get('invite') === 'on') await invite(userId, clientId);
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=contacts&done=contact`);
}

export async function sendPortalInvite(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const userId = id(formData);
  if (clientId && userId) await invite(userId, clientId);
  redirect(`/admin/clients/${clientId}?tab=contacts&done=invite`);
}

export async function removePortalUserAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const userId = id(formData);
  if (clientId && userId) {
    await removePortalUser(clientId, userId);
    await logActivity({ clientId, action: 'portal_user_removed', detail: String(userId) });
  }
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=contacts&done=removed`);
}

export async function answerRequestAction(formData: FormData): Promise<void> {
  await requireAdmin('clients');
  const clientId = id(formData, 'client');
  const requestId = id(formData);
  const status = (['new', 'in_review', 'answered', 'booked', 'closed'] as const).find(value => value === formData.get('status')) ?? 'answered';
  const reply = text(formData, 'reply', 3000) || null;
  if (!clientId || !requestId) redirect('/admin/clients');
  await answerRequest(clientId, requestId, status, reply);
  await logActivity({ clientId, action: 'request', detail: `${requestId}: ${status}` });
  revalidatePath('/admin/clients', 'layout');
  redirect(`/admin/clients/${clientId}?tab=requests&done=request`);
}
