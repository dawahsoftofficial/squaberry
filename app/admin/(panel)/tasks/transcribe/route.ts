import { actorName, canOpen, getAdminAccess } from '@/lib/auth';
import { MAX_NOTE_LENGTH } from '@/lib/task-meta';
import { correctSpeech } from '@/lib/task-ai';
import { TranscribeError, overLimit, transcribe, transcribeReady, vocabulary } from '@/lib/task-voice';

// POST /admin/tasks/transcribe (multipart: project, audio): turns a voice note into text. Admin-only;
// the recording is sent on to OpenAI and not kept.

const MAX_BYTES = 20 * 1024 * 1024;
const types: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return fail(401, 'Sign in again to use voice notes.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Recordings must come from this site.');
  if (!transcribeReady()) return fail(503, 'Speech to text isn’t set up here (OPENAI_API_KEY).');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, 'That recording couldn’t be read.');
  }
  const projectId = Number(form.get('project'));
  const audio = form.get('audio');
  if (!Number.isInteger(projectId) || projectId < 1 || !(audio instanceof File) || !audio.size) return fail(400, 'That recording was empty.');
  if (audio.size > MAX_BYTES) return fail(413, 'That recording is too long.');
  const extension = types[audio.type.split(';')[0]];
  if (!extension) return fail(415, 'This browser records in a format that can’t be read. Try Chrome, Edge or Safari.');
  if (overLimit(await actorName(access))) return fail(429, 'That’s a lot of notes this hour. Try again a little later.');

  try {
    const context = await vocabulary(projectId);
    const { projects, people, names } = context;
    const text = await transcribe(audio, `note.${extension}`, [...people, ...projects.map(project => project.name), ...names]);
    // The model writes spoken Urdu in Hindi script, so Claude puts it into Roman letters (and corrects it)
    // before anyone sees it. English goes back at once and is corrected on the page.
    const rewritten = /[\u0900-\u097F\u0600-\u06FF]/.test(text) ? await correctSpeech(text, [], '', context, false) : null;
    return Response.json({ text: (rewritten ?? text).slice(0, MAX_NOTE_LENGTH), checked: rewritten !== null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof TranscribeError) return fail(502, error.message);
    console.error('A voice note failed:', error instanceof Error ? error.message : error);
    return fail(500, 'Something went wrong with that recording.');
  }
}
