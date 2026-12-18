import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { actorName, canOpen, getAdminAccess } from '@/lib/auth';
import { privateKey, putPrivateObject, spacesConfigured } from '@/lib/spaces';
import { MAX_TASK_FILE_BYTES, taskFileExtension, taskFileTypes } from '@/lib/task-files';
import { addTaskAttachment, getTaskProjectId } from '@/lib/tasks';

// POST /admin/tasks/upload (multipart: task, file): stores one attachment privately in Spaces.
// Admin-only; the type comes from an allowlist of extensions, never from what the browser claims.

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
  const name = (file.name || 'pasted-image.png').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200) || 'file';
  const ext = taskFileExtension(name);
  if (!ext) return fail(415, 'That file type can’t be attached. Images, PDFs, Word, Excel, PowerPoint, text, CSV, ZIP and video files work.');
  if (!(await getTaskProjectId(taskId))) return fail(404, 'That task no longer exists.');

  const mime = taskFileTypes[ext];
  const key = privateKey(`tasks/${taskId}/${randomUUID()}.${ext}`);
  try {
    await putPrivateObject(key, Buffer.from(await file.arrayBuffer()), mime);
  } catch (error) {
    console.error('Task file upload failed:', error instanceof Error ? error.message : error);
    return fail(502, 'The file couldn’t be stored. Try again in a moment.');
  }
  const attachment = await addTaskAttachment({ taskId, name, objectKey: key, mime, size: file.size, uploadedBy: await actorName(access!) });
  revalidatePath('/admin/tasks');
  return Response.json({ attachment }, { headers: { 'Cache-Control': 'no-store' } });
}
