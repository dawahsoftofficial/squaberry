import { draftSpokenTasks, type SpokenTask } from '@/lib/task-ai';
import { linkBusy, recordSpeakUse, speakLinkOwner, spokenTaskKey } from '@/lib/task-links';
import { MAX_NOTE_LENGTH } from '@/lib/task-meta';
import { createTask, ensureColumns, inboxProjectId, listTaskColumns } from '@/lib/tasks';
import { TranscribeError, transcribe, transcribeReady, vocabulary } from '@/lib/task-voice';

// POST /speak/<token>/add (multipart: id, and audio or text): writes what was said up as tasks and adds them
// straight to their boards, or to "No project". Works from the link alone, so it can only add tasks. The
// recording goes to OpenAI and isn't kept.

const MAX_BYTES = 20 * 1024 * 1024;
const types: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg' };
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

export type AddedTask = { id: number; key: string; title: string; notes: string; projectId: number; assignee: string; due: string };
export type SpeakReply = { heard: string; tasks: AddedTask[]; note?: string };

// A phone that loses its signal sends the same note again when it's back. Each note carries its own id, so
// a repeat gets the first answer instead of adding the tasks twice.
const answered = new Map<string, { at: number; reply: Promise<SpeakReply> }>();

async function addTasks(token: string, speaker: string, words: string): Promise<SpeakReply> {
  const [{ projects, people, names }, inbox] = await Promise.all([vocabulary(), inboxProjectId()]);
  let drafts: SpokenTask[];
  let note: string | undefined;
  try {
    drafts = await draftSpokenTasks(words, { projects: projects.filter(project => !project.is_inbox), people, names, speaker });
  } catch (error) {
    // Never lose what was said: keep the words themselves as one task.
    console.error('A spoken task could not be written up:', error instanceof Error ? error.message : error);
    const flat = words.replace(/\s+/g, ' ').trim();
    drafts = [{ title: flat.length > 90 ? `${flat.slice(0, 90).trimEnd()}…` : flat, notes: flat.length > 90 ? words.slice(0, 4000) : '', projectId: null, assignee: '', due: '' }];
    note = 'The AI couldn’t be reached, so this was added exactly as you said it.';
  }

  const added: AddedTask[] = [];
  // New cards go to the top of a column, so adding them last to first keeps their order.
  for (const draft of [...drafts].reverse()) {
    const projectId = draft.projectId ?? inbox;
    await ensureColumns(projectId);
    const columns = await listTaskColumns(projectId);
    const column = columns.find(item => !item.is_done) ?? columns[0];
    const id = column && await createTask({ columnId: column.id, title: draft.title, notes: draft.notes || null, assignee: draft.assignee || null, dueDate: draft.due || null, createdBy: speaker });
    if (id) added.unshift({ ...draft, id, projectId, key: spokenTaskKey(token, id) });
  }
  if (added.length) await recordSpeakUse(token);
  return { heard: words, tasks: added, note };
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const speaker = await speakLinkOwner(token);
  if (!speaker) return fail(404, 'This link has stopped working. Get your new one from the Tasks page.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Recordings must come from this site.');
  if (Number(request.headers.get('content-length')) > MAX_BYTES + 10_000) return fail(413, 'That recording is too long.');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, 'That recording couldn’t be read.');
  }
  const noteId = String(form.get('id') ?? '');
  const audio = form.get('audio');
  const typed = String(form.get('text') ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTE_LENGTH);
  if (!/^[\w-]{8,64}$/.test(noteId) || (!typed && !(audio instanceof File && audio.size))) return fail(400, 'Say or type a task first.');

  for (const [key, item] of answered) if (item.at < Date.now() - 30 * 60 * 1000) answered.delete(key);
  const key = `${token}:${noteId}`;
  let answer = answered.get(key);
  if (!answer) {
    let extension = '';
    if (!typed && audio instanceof File) {
      if (!transcribeReady()) return fail(503, 'Speech to text isn’t set up here. Type the task instead.');
      if (audio.size > MAX_BYTES) return fail(413, 'That recording is too long.');
      extension = types[audio.type.split(';')[0]] ?? '';
      if (!extension) return fail(415, 'This browser records in a format that can’t be read. Try Chrome, Edge or Safari.');
    }
    if (linkBusy(`speak:${token}`, 100)) return fail(429, 'That’s a lot of tasks this hour. Try again a little later.');
    const work = async (): Promise<SpeakReply> => {
      let words = typed;
      if (!words && audio instanceof File) {
        const { projects, people, names } = await vocabulary();
        words = (await transcribe(audio, `note.${extension}`, [...people, ...projects.filter(project => !project.is_inbox).map(project => project.name), ...names])).slice(0, MAX_NOTE_LENGTH);
      }
      return words ? addTasks(token, speaker, words) : { heard: '', tasks: [] };
    };
    answer = { at: Date.now(), reply: work() };
    answered.set(key, answer);
  }
  try {
    return Response.json(await answer.reply, { headers });
  } catch (error) {
    answered.delete(key);
    if (error instanceof TranscribeError) return fail(502, error.message);
    console.error('A spoken task failed:', error instanceof Error ? error.message : error);
    return fail(500, 'Something went wrong.');
  }
}
