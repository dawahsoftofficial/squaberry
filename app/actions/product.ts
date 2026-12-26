'use server';

import { saveProductSignup, signupSuccess, type ProductSignupState } from '@/lib/product-signup';
import { visitorKey } from '@/lib/rate-limit';
import { screenSubmission, spendFormToken } from '@/lib/spam';

/** Product page signup: saved as a product enquiry, then emailed to the team and the visitor (lib/product-signup.ts). */
export async function submitProductSignup(_previous: ProductSignupState, formData: FormData): Promise<ProductSignupState> {
  // Bots that fill the hidden honeypot field get a quiet "success" and nothing is stored.
  if (String(formData.get('website') ?? '').trim()) return signupSuccess;
  const token = String(formData.get('token') ?? '').trim().slice(0, 200);
  return saveProductSignup({
    field: name => formData.get(name),
    visitor: await visitorKey(),
    screen: fields => screenSubmission(token, fields),
    onAccepted: () => spendFormToken(token),
  });
}
