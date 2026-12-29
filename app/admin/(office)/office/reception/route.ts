import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { actorName, canOpen, getAdminAccess } from '@/lib/auth';
import { listRepos } from '@/lib/github';
import { officeId } from '@/lib/office';
import { answerDesk, deskReady, RECEPTIONIST, tellDesk } from '@/lib/reception';
import { correctSpeech } from '@/lib/task-ai';
import { overLimit, transcribe, transcribeReady, TranscribeError, vocabulary } from '@/lib/task-voice';

// POST /admin/office/reception (multipart: text, or audio): something said to the receptionist. You must be
// standing at the desk. What was said and the answer go to everyone there through the live service, so this
// only says whether it was heard. Recordings are passed to OpenAI and not kept.

const MAX_BYTES = 3 * 1024 * 1024, MAX_TEXT = 4000;
const types: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg' };
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return fail(401, 'Sign in again to talk to the receptionist.');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Messages must come from this site.');
  if (!deskReady()) return fail(503, `${RECEPTIONIST} isn’t set up here yet: ANTHROPIC_API_KEY is missing on the server.`);
  let form: FormData;
  try { form = await request.formData(); } catch { return fail(400, 'That couldn’t be read.'); }
  const audio = form.get('audio'), typed = !(audio instanceof File), by = { id: officeId(access), name: await actorName(access) };
  let text = String(form.get('text') ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
  if (typed && !text) return fail(400, 'Say or type something first.');

  try {
    if (!(await tellDesk(null, by.id)).here) return fail(409, `Go to the reception desk to talk to ${RECEPTIONIST}.`);
    if (overLimit(by.name)) return fail(429, 'That’s a lot of messages this hour. Try again a little later.');
    if (!typed) {
      if (!transcribeReady()) return fail(503, 'Speech to text isn’t set up here (OPENAI_API_KEY). You can type instead.');
      const extension = types[audio.type.split(';')[0]];
      if (!extension || !audio.size) return fail(415, 'This browser’s recording can’t be read. You can type instead.');
      if (audio.size > MAX_BYTES) return fail(413, 'That was too long to hear in one go.');
      const [context, repos] = await Promise.all([vocabulary(), listRepos().catch(() => [])]);
      text = await transcribe(audio, `said.${extension}`, [RECEPTIONIST, ...context.people, ...context.projects.map(item => item.name), ...repos.slice(0, 80).map(repo => repo.name.replace(/[-_]/g, ' '))]);
      // Spoken Urdu comes back in Hindi or Arabic script: Claude puts it into Roman letters.
      if (/[\u0900-\u097F\u0600-\u06FF]/.test(text)) text = (await correctSpeech(text, [], '', context, false)) ?? text;
      text = text.trim().slice(0, MAX_TEXT);
      if (!text) return Response.json({ heard: false }, { headers });
    }
    const { here } = await tellDesk({ k: 'said', id: randomUUID(), by: by.id, name: by.name, text }, by.id);
    if (!here) return fail(409, `Stay at the reception desk to talk to ${RECEPTIONIST}.`);
    after(() => answerDesk({ by, text, typed }));
    return Response.json({ heard: true }, { headers });
  } catch (error) {
    if (error instanceof TranscribeError) return fail(502, error.message);
    console.error('The reception desk failed:', error instanceof Error ? error.message : error);
    return fail(500, 'Something went wrong at the desk. Try again.');
  }
}
