import { actorName, canOpen, getAdminAccess, hasFullAccess } from '@/lib/auth';
import { listSignoffs, signoffFacts } from '@/lib/signoff';
import { TaskAiError, askManager, type ManagerPicture, type ManagerTurn } from '@/lib/task-ai';
import { MAX_MANAGER_PICTURES, MAX_NOTE_LENGTH } from '@/lib/task-meta';
import { listOpenTasks, listWorkload } from '@/lib/tasks';
import { overLimit, vocabulary } from '@/lib/task-voice';

// POST /admin/tasks/ask (multipart: project, text, history, picture…): one message to the AI manager.
// Admin-only. The page shrinks the pictures first, so a request stays under nginx's usual 1 MB limit;
// they are only read here, and the originals are attached to the tasks once those are added.

const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
const MAX_TURNS = 12;
const pictureTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

/** Earlier messages, as plain text. The conversation has to start with the person. */
function turnsFrom(value: FormDataEntryValue | null): ManagerTurn[] {
  let list: unknown;
  try { list = JSON.parse(String(value ?? '[]')); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const turns = list.slice(-MAX_TURNS).flatMap((turn: { role?: unknown; text?: unknown } | null): ManagerTurn[] => {
    const text = String(turn?.text ?? '').trim().slice(0, MAX_NOTE_LENGTH);
    return text && (turn?.role === 'user' || turn?.role === 'assistant') ? [{ role: turn.role, text }] : [];
  });
  const first = turns.findIndex(turn => turn.role === 'user');
  return first < 0 ? [] : turns.slice(first);
}

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return fail(401, 'Sign in again to use the AI manager.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Messages must come from this site.');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, 'That message couldn’t be read.');
  }
  const projectId = Number(form.get('project'));
  const said = String(form.get('text') ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTE_LENGTH);
  const files = form.getAll('picture').filter((item): item is File => item instanceof File);
  if (!Number.isInteger(projectId) || projectId < 1 || (!said && !files.length)) return fail(400, 'Say or type something first.');
  if (files.length > MAX_MANAGER_PICTURES) return fail(400, `Send up to ${MAX_MANAGER_PICTURES} pictures at a time.`);
  if (files.some(file => !file.size || file.size > MAX_PICTURE_BYTES)) return fail(413, 'One of those pictures is too big.');
  const pictures: ManagerPicture[] = [];
  for (const file of files) {
    const type = pictureTypes.find(item => item === file.type);
    if (!type) return fail(415, 'Only PNG, JPG, GIF and WebP pictures can be read.');
    pictures.push({ type, data: Buffer.from(await file.arrayBuffer()).toString('base64') });
  }
  const speaker = await actorName(access);
  if (overLimit(speaker)) return fail(429, 'That’s a lot of messages this hour. Try again a little later.');

  try {
    // The shared Admin login has no tasks of its own, so it signs off for the whole team. Only the site
    // admin and Administrators see other people's reports.
    const [{ projects, people, names }, open, workload, day, reports] = await Promise.all([
      vocabulary(projectId), listOpenTasks(), listWorkload(),
      signoffFacts(speaker, access.kind === 'admin' ? 'team' : 'mine'), listSignoffs(hasFullAccess(access) ? null : speaker, 60),
    ]);
    const signedOff = reports.filter(report => report.day === day.day).map(report => ({ person: report.author, whole_team: report.scope === 'team', report: report.summary }));
    if (!projects.some(project => project.id === projectId)) return fail(404, 'That project no longer exists. Reload the page.');
    return Response.json(await askManager(said, pictures, turnsFrom(form.get('history')), { projects, people, names, currentProjectId: projectId, speaker, open, workload, day, signedOff }), { headers });
  } catch (error) {
    if (error instanceof TaskAiError) return fail(502, error.message);
    console.error('The AI manager failed:', error instanceof Error ? error.message : error);
    return fail(500, 'Something went wrong. Your message is still here, so try again.');
  }
}
