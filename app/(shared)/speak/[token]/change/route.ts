import { linkBusy, speakLinkOwner, spokenTaskKeyValid } from '@/lib/task-links';
import { deletePrivateObject } from '@/lib/spaces';
import { deleteTask, getTaskProjectId, listTaskProjects, moveTaskToProject, updateTask } from '@/lib/tasks';
import { vocabulary } from '@/lib/task-voice';

// POST /speak/<token>/change (JSON: id, key, and title, projectId, assignee or remove): corrects or undoes a
// task this link has just added. The key, signed when the task was added, is what proves that.

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await speakLinkOwner(token))) return fail(404, 'This link has stopped working. Get your new one from the Tasks page.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Changes must come from this site.');
  const body = (await request.json().catch(() => null)) as { id?: unknown; key?: unknown; title?: unknown; projectId?: unknown; assignee?: unknown; remove?: unknown } | null;
  const id = Number(body?.id);
  if (!body || !Number.isInteger(id) || !spokenTaskKeyValid(token, id, body.key)) return fail(403, 'Open the task on the board to change it.');
  if (linkBusy(`speak-change:${token}`, 300)) return fail(429, 'That’s a lot of changes this hour. Try again a little later.');

  try {
    if (body.remove === true) {
      const files = await deleteTask(id);
      await Promise.all(files.map(key => deletePrivateObject(key).catch(() => undefined)));
      return Response.json({ ok: true }, { headers });
    }
    if (!(await getTaskProjectId(id))) return fail(404, 'That task has been deleted.');
    if (body.title !== undefined) {
      const title = String(body.title).replace(/\s+/g, ' ').trim().slice(0, 200);
      if (title) await updateTask(id, { title });
    }
    if (body.assignee !== undefined) {
      const assignee = String(body.assignee ?? '');
      if (assignee && !(await vocabulary()).people.includes(assignee)) return fail(400, 'That person isn’t on the team any more.');
      await updateTask(id, { assignee: assignee || null });
    }
    if (body.projectId !== undefined) {
      const projectId = Number(body.projectId);
      if (!(await listTaskProjects()).some(project => project.id === projectId) || !(await moveTaskToProject(id, projectId))) return fail(400, 'That project no longer exists.');
    }
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    console.error('A spoken task could not be changed:', error instanceof Error ? error.message : error);
    return fail(500, 'That change couldn’t be saved. Try again.');
  }
}
