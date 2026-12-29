import { enterAsGuest } from '@/lib/arena';

// A guest comes in with the password, then again every minute with their pass for a fresh ticket.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const reply = (body: unknown, status: number) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  if ((request.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin' || Number(request.headers.get('content-length') ?? 0) > 2000) return reply({ error: 'Not allowed.' }, 403);
  try {
    const entry = await enterAsGuest((await params).token, (await request.json()) ?? {});
    return reply(entry, 'error' in entry ? (entry.gone ? 410 : 401) : 200);
  } catch (error) {
    console.error('A guest could not be let in:', error instanceof Error ? error.message : error);
    return reply({ error: 'Something went wrong. Try again in a moment.' }, 503);
  }
}
