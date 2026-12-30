import { apiReply, withApp } from '@/lib/api-v1';

export const dynamic = 'force-dynamic';

/** Checks a key: says which product it belongs to. */
export async function GET(request: Request) {
  return withApp(request, async app => apiReply(200, { ok: true, product: app.name }));
}
