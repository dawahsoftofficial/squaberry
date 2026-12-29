import { canOpen, getAdminAccess } from '@/lib/auth';
import { officeState } from '@/lib/office';

// Fetched every minute by the office page: rooms, to-dos and a fresh ticket for the live service.
export async function GET() {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return Response.json({ error: 'Sign in again.' }, { status: 401 });
  try {
    return Response.json(await officeState(access), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('The office could not be loaded:', error instanceof Error ? error.message : error);
    return Response.json({ error: 'The office couldn’t be loaded.' }, { status: 503 });
  }
}
