import { actorName, canOpen, getAdminAccess, hasFullAccess } from '@/lib/auth';
import { nudgesFor } from '@/lib/task-nudges';
import { listOpenTasks, listTaskProjects } from '@/lib/tasks';

// GET /admin/tasks/nudges: what the AI manager should chase the signed-in person about. A route rather
// than an action, so a check in the background after a session ends can't send anyone to the sign-in page.

const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return Response.json({ error: 'Sign in again.' }, { status: 401, headers });
  try {
    const [open, projects, me] = await Promise.all([listOpenTasks(), listTaskProjects(), actorName(access)]);
    return Response.json(nudgesFor(open, projects, me, hasFullAccess(access)), { headers });
  } catch (error) {
    console.error('Reminders could not be loaded:', error instanceof Error ? error.message : error);
    return Response.json({ error: 'Reminders couldn’t be loaded.' }, { status: 500, headers });
  }
}
