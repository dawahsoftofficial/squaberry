import { revalidatePath } from 'next/cache';
import { actorName, canOpen, getAdminAccess } from '@/lib/auth';
import { addDriveFile, findSameFile, likelyTask, loadDrive, placeExists, viewerFor } from '@/lib/drive';
import { isPlace, joinName } from '@/lib/drive-rules';
import { cleanFileName, fileProblem, fingerprint, storeFile } from '@/lib/drive-upload';
import { deletePrivateObject, spacesConfigured } from '@/lib/spaces';
import { MAX_TASK_FILE_BYTES } from '@/lib/task-files';

// POST /admin/drive/upload (multipart: project, place, file): adds one file to a project's drive. Replies
// with the file under its new name, with where it already is if the project has the same one, or with why
// it was refused.

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'drive')) return fail(401, 'Sign in again to add files.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Uploads must come from this site.');
  if (!spacesConfigured()) return fail(503, 'File storage isn’t set up (SPACES_* settings).');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, 'That upload couldn’t be read.');
  }
  const projectId = Number(form.get('project'));
  const place = String(form.get('place') ?? '');
  const file = form.get('file');
  if (!Number.isInteger(projectId) || projectId < 1 || !isPlace(place) || !(file instanceof File)) return fail(400, 'Choose a file to add.');
  if (file.size > MAX_TASK_FILE_BYTES) return fail(413, 'Files can be up to 20 MB. For bigger ones, put a link in a note.');
  const viewer = viewerFor(access);
  if (!(await placeExists(projectId, place, viewer))) return fail(404, 'That folder has gone. Reload the page.');

  const name = cleanFileName(file.name);
  const contents = Buffer.from(await file.arrayBuffer());
  const problem = fileProblem(name, contents);
  if (problem) return fail(415, problem);

  const sha256 = fingerprint(contents);
  const same = await findSameFile(projectId, { sha256, name, size: contents.length });
  if (same) {
    // A locked folder's files aren't mentioned to people who can't open it, so for them it's added as new.
    const found = (await loadDrive(viewer, projectId)).files.find(item => item.ref === same);
    if (found) return Response.json({ same: { name: joinName(found.name), where: found.placeName || 'the project’s files' } }, { headers });
  }

  let stored;
  try {
    stored = await storeFile(`drive/${projectId}`, name, contents);
  } catch (error) {
    console.error('Drive upload failed:', error instanceof Error ? error.message : error);
    return fail(502, 'The file couldn’t be stored. Try again in a moment.');
  }
  const ref = await addDriveFile({ projectId, place, ...stored, sha256, by: await actorName(access) }, viewer).catch(error => { console.error('Drive file could not be recorded:', error instanceof Error ? error.message : error); return null; });
  if (!ref) {
    await deletePrivateObject(stored.key).catch(() => undefined);
    return fail(409, 'That folder has just been deleted, so the file wasn’t added.');
  }
  revalidatePath('/admin/drive', 'layout');
  revalidatePath('/admin/tasks');
  const drive = await loadDrive(viewer, projectId);
  const task = place ? null : likelyTask(drive, projectId, name);
  return Response.json({ file: drive.files.find(item => item.ref === ref), suggest: task ? { place: `t${task.id}`, title: task.title } : null }, { headers });
}
