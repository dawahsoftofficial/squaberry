import 'server-only';
import { listTeamUsers } from './data';
import { safeAllProjects } from './portfolio';
import { products } from './products';
import { listTaskProjects, listTasks } from './tasks';

// Speech to text for voice notes, with OpenAI (OPENAI_API_KEY). The recording is passed straight on and
// never stored here. Without the key, the page falls back to the browser's own (much weaker) recogniser.

const MODEL = 'gpt-transcribe';

/** A problem worth showing to the person as it is. */
export class TranscribeError extends Error {}

export const transcribeReady = () => Boolean(process.env.OPENAI_API_KEY);

// Each call to a paid service costs a little, so cap them per person (in memory, like the site's other limits).
const HOURLY_LIMIT = 200;
const recent = new Map<string, number[]>();
export function overLimit(who: string): boolean {
  const cutoff = Date.now() - 60 * 60 * 1000;
  const stamps = (recent.get(who) ?? []).filter(time => time > cutoff);
  if (stamps.length >= HOURLY_LIMIT) return true;
  recent.set(who, [...stamps, Date.now()]);
  return false;
}

/** Names people are likely to say, so they're recognised and spelt right. */
export async function vocabulary(projectId?: number) {
  const [projects, users, portfolio, tasks] = await Promise.all([listTaskProjects(), listTeamUsers(), safeAllProjects(), projectId ? listTasks(projectId) : []]);
  return {
    projects,
    people: [...new Set(['Admin', ...users.filter(user => user.active).map(user => user.name)])],
    names: [...new Set([...portfolio.map(item => item.title), ...products.map(product => product.name)])],
    titles: tasks.slice(0, 40).map(task => task.title),
  };
}

export async function transcribe(audio: Blob, fileName: string, words: string[]): Promise<string> {
  const form = new FormData();
  form.set('model', MODEL);
  form.set('file', audio, fileName);
  for (const language of ['ur', 'en']) form.append('languages[]', language);
  // One name per field; the API refuses the whole request over angle brackets or line breaks.
  for (const word of new Set(words.map(item => item.replace(/[<>\s]+/g, ' ').trim().slice(0, 80)).filter(Boolean))) form.append('keywords[]', word);

  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    console.error('OpenAI could not be reached:', error instanceof Error ? error.message : error);
    throw new TranscribeError('The transcription service couldn’t be reached.');
  }
  const reply = (await response.json().catch(() => null)) as { text?: string; error?: { code?: string; type?: string } } | null;
  if (!response.ok || typeof reply?.text !== 'string') {
    const code = reply?.error?.code ?? reply?.error?.type ?? '';
    console.error('OpenAI could not transcribe a voice note:', response.status, code);
    if (response.status === 401) throw new TranscribeError('OpenAI didn’t accept the API key. Check OPENAI_API_KEY on the server.');
    if (code === 'insufficient_quota') throw new TranscribeError('The OpenAI account has run out of credit.');
    if (response.status === 429) throw new TranscribeError('OpenAI is busy right now.');
    throw new TranscribeError('The recording couldn’t be turned into text.');
  }
  return reply.text.trim();
}
