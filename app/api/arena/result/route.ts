import { countArenaMatch } from '@/lib/arena';

// Takes a finished Office Arena match for the all-time scores. No sign-in, because a guest may be the last one
// there: the live service signed it, and a match only counts once.
export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 5000) return new Response(null, { status: 413 });
  try {
    return new Response(null, { status: (await countArenaMatch((await request.json())?.note)) ? 204 : 400 });
  } catch (error) {
    console.error('An Arena match could not be counted:', error instanceof Error ? error.message : error);
    return new Response(null, { status: 503 });
  }
}
