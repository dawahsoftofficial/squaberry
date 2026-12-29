import { createHash } from 'node:crypto';
import { visitorKey } from '@/lib/rate-limit';
import { recordVisit } from '@/lib/visits';

// Counts a visitor who arrived from another website (components/VisitTracker.tsx). It always answers
// 204, so it says nothing about what is tracked and a failure never shows on the page.

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp/i;
const done = () => new Response(null, { status: 204 });

export async function POST(request: Request): Promise<Response> {
  const agent = request.headers.get('user-agent') ?? '';
  // Browsers say where a request was made from; only our own pages may count a visit.
  if (!agent || BOTS.test(agent) || (request.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') return done();
  if (Number(request.headers.get('content-length') ?? 0) > 4000) return done();
  try {
    const body = (await request.json()) as { ref?: unknown; referrer?: unknown };
    const visitor = createHash('sha256').update(`${await visitorKey()}\n${agent}`).digest('base64url');
    await recordVisit({ ref: String(body.ref ?? '').slice(0, 80), referrer: String(body.referrer ?? '').slice(0, 2000), visitor });
  } catch (error) {
    console.error('A visit could not be counted:', error instanceof Error ? error.message : error);
  }
  return done();
}
