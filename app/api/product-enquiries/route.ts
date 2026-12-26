import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { saveProductSignup } from '@/lib/product-signup';
import { screenContent } from '@/lib/spam';

// Product enquiries from our other sites, such as the Amanah AI page (its own repository). Their server
// posts here, never the visitor's browser, so there is no CORS and the key stays secret:
//
//   POST /api/product-enquiries
//   Authorization: Bearer <PRODUCT_ENQUIRY_KEY>
//   { product, name, email, company, phone, interest, message, source, visitor, checked }
//
// `source` is shown in the admin as where it came from. `visitor` is any fixed code for the sender (not
// their IP address), used only for the hourly limit. `checked` says the site proved a person filled in
// its form; without it, the spam check is stricter, as it is for our own forms.
// The reply is { status, message, errors }, the same as our own product form gets.

export const dynamic = 'force-dynamic';

const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const digest = (value: string) => createHash('sha256').update(value).digest();

export async function POST(request: NextRequest) {
  const key = process.env.PRODUCT_ENQUIRY_KEY ?? '';
  if (key.length < 32) return reply(503, { error: 'not configured' });
  const given = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!timingSafeEqual(digest(given), digest(key))) return reply(401, { error: 'unauthorised' });

  const text = await request.text();
  let body: Record<string, unknown> | null = null;
  try {
    const value: unknown = text.length <= 20_000 ? JSON.parse(text) : null;
    if (value && typeof value === 'object' && !Array.isArray(value)) body = value as Record<string, unknown>;
  } catch { /* not JSON */ }
  if (!body) return reply(400, { error: 'invalid' });

  const fields = body;
  const result = await saveProductSignup({
    field: name => fields[name],
    visitor: `site:${String(fields.visitor ?? 'unknown').slice(0, 100)}`,
    source: typeof fields.source === 'string' ? fields.source : undefined,
    screen: sent => screenContent(sent, fields.checked === true),
  });
  return reply(200, result);
}
