import { revalidatePath } from 'next/cache';
import { actorName, canOpen, getAdminAccess } from '@/lib/auth';
import { attachmentNames, findSameFile } from '@/lib/drive';
import { cleanFileName, fileProblem, fingerprint, storeFile } from '@/lib/drive-upload';
import { spacesConfigured } from '@/lib/spaces';
import { MAX_TASK_FILE_BYTES } from '@/lib/task-files';
import { addTaskAttachment, getTaskProjectId } from '@/lib/tasks';

// POST /admin/tasks/upload (multipart: task, file): stores one attachment privately in Spaces.
// Admin-only. The checks are the drive's (lib/drive-upload.ts), because attachments show there too.

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!canOpen(access, 'tasks')) return fail(401, 'Sign in again to upload files.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Uploads must come from this site.');
  if (!spacesConfigured()) return fail(503, 'File storage isn’t set up (SPACES_* settings).');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, 'That upload couldn’t be read.');
  }
  const taskId = Number(form.get('task'));
  const file = form.get('file');
  if (!Number.isInteger(taskId) || taskId < 1 || !(file instanceof File)) return fail(400, 'Choose a file to attach.');
  if (!file.size) return fail(400, 'That file is empty.');
  if (file.size > MAX_TASK_FILE_BYTES) return fail(413, 'Files can be up to 20 MB.');
  const name = cleanFileName(file.name);
  const contents = Buffer.from(await file.arrayBuffer());
  const problem = fileProblem(name, contents);
  if (problem) return fail(415, problem);
  const projectId = await getTaskProjectId(taskId);
  if (!projectId) return fail(404, 'That task no longer exists.');
  const sha256 = fingerprint(contents);
  if (await findSameFile(projectId, { sha256, name, size: contents.length }, taskId)) return fail(409, 'It’s already on this task, so it wasn’t added twice.');

  let stored;
  try {
    stored = await storeFile(`tasks/${taskId}`, name, contents);
  } catch (error) {
    console.error('Task file upload failed:', error instanceof Error ? error.message : error);
    return fail(502, 'The file couldn’t be stored. Try again in a moment.');
  }
  const attachment = await addTaskAttachment({ taskId, name, objectKey: stored.key, mime: stored.mime, size: stored.size, sha256, uploadedBy: await actorName(access!) });
  attachment.drive_name = (await attachmentNames(taskId).catch(() => null))?.get(attachment.id);
  revalidatePath('/admin/tasks');
  return Response.json({ attachment }, { headers: { 'Cache-Control': 'no-store' } });
}
