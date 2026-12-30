import { requireAdmin } from '@/lib/auth';
import { openApiDocument } from '@/lib/openapi';

export const dynamic = 'force-dynamic';

/** The API as an OpenAPI file, for Swagger, Postman and the like. */
export async function GET() {
  await requireAdmin('api_keys');
  return new Response(JSON.stringify(openApiDocument(), null, 2), {
    headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="squaberry-openapi.json"', 'Cache-Control': 'no-store' },
  });
}
