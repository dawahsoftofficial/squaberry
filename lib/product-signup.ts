import 'server-only';
import { after } from 'next/server';
import { createEnquiry } from './data';
import { sendConfirmationEmail, sendEnquiryEmail } from './mail';
import { getProduct, signupInterests } from './products';
import { rateLimited } from './rate-limit';
import { acceptanceLimit, type SpamFields } from './spam';

// Product enquiries, however they arrive: the form on a product page (app/actions/product.ts) and other
// Squaberry sites that send theirs here (app/api/product-enquiries/route.ts). Each checks that a person
// filled in the form, then the same rules, spam checks, saving and emails apply.

export type ProductSignupState = {
  status: 'idle' | 'success' | 'error';
  message: string;
  errors: Partial<Record<'name' | 'email' | 'company' | 'phone' | 'interest' | 'message', string>>;
};

export const signupSuccess: ProductSignupState = { status: 'success', message: 'Thanks, you’re signed up. We’ll be in touch by email.', errors: {} };

const line = (value: unknown, max: number) => (typeof value === 'string' ? value : '').replace(/\s+/g, ' ').trim().slice(0, max);

export type ProductSignup = {
  /** The form's fields, as sent: product, name, email, company, phone, interest, message. */
  field: (name: string) => unknown;
  /** Who is sending it, for the hourly limit. Never stored. */
  visitor: string;
  /** Where it came from, shown in the admin. Defaults to the product's own page. */
  source?: string;
  screen: (fields: SpamFields) => 'spam' | 'duplicate' | 'ok';
  onAccepted?: () => void;
};

/** Checks, saves and emails a product enquiry (enquiries.product). */
export async function saveProductSignup({ field, visitor, source, screen, onAccepted }: ProductSignup): Promise<ProductSignupState> {
  const product = getProduct(line(field('product'), 60));
  if (!product) return { status: 'error', message: 'Please choose a product and try again.', errors: {} };

  const name = line(field('name'), 120);
  const email = line(field('email'), 254);
  const company = line(field('company'), 120);
  const phone = line(field('phone'), 40);
  const interest = line(field('interest'), 60);
  const sentMessage = field('message');
  const message = (typeof sentMessage === 'string' ? sentMessage : '').replace(/\r\n/g, '\n').trim();

  const errors: ProductSignupState['errors'] = {};
  if (!name) errors.name = 'Please tell us your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Please enter a valid email address.';
  if (!company) errors.company = `Please tell us your ${product.organisation ?? 'business'} name.`;
  if (phone && !/^\+?[\d\s()-]{7,20}$/.test(phone)) errors.phone = 'Please enter a valid phone number, or leave it empty.';
  if (!(signupInterests as readonly string[]).includes(interest)) errors.interest = 'Please choose what you’d like.';
  if (message.length > 3000) errors.message = 'Please keep your message under 3,000 characters.';
  if (Object.keys(errors).length) return { status: 'error', message: 'Please check the highlighted fields and try again.', errors };

  if (rateLimited(visitor)) {
    return { status: 'error', message: 'You’ve sent several requests in a short time. Please try again later or email hello@squaberry.co.uk.', errors: {} };
  }

  // Spam checks (lib/spam.ts): spam and repeats get the same quiet "success", so bots learn nothing.
  const verdict = screen({ name, email, company, message: message || `${interest} ${product.slug}` });
  if (verdict !== 'ok') {
    console.info(`Product signup not saved: ${verdict}.`);
    return signupSuccess;
  }
  const limit = acceptanceLimit(email, message || product.slug);
  if (limit) {
    return {
      status: 'error',
      message: limit === 'email'
        ? 'We’ve already received several messages from this address today. We’ll reply soon, or email hello@squaberry.co.uk.'
        : 'We’re receiving a lot of messages right now. Please try again in a little while or email hello@squaberry.co.uk.',
      errors: {},
    };
  }
  onAccepted?.();

  const enquiry = {
    name,
    email,
    company,
    topic: interest,
    message,
    source_page: line(source, 120) || `Product: ${product.name}`,
    product: product.slug,
    phone: phone || null,
  };
  try {
    const id = await createEnquiry(enquiry);
    after(async () => {
      await sendEnquiryEmail({ id, ...enquiry });
      await sendConfirmationEmail({ id, ...enquiry });
    });
  } catch (error) {
    console.error('Product signup could not be saved:', error instanceof Error ? error.message : error);
    return { status: 'error', message: 'Sorry, that didn’t go through. Please try again or email hello@squaberry.co.uk.', errors: {} };
  }
  return signupSuccess;
}
