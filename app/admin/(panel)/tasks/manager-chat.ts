import { useSyncExternalStore } from 'react';
import { addSuggestedTasksAction, correctSpeechAction } from '../../ai-manager-actions';
import { shrinkPictures, type Picture } from './pictures';
import { uploadTaskFile } from './task-ui';
import { transcribeNote } from './useRecorder';
import type { ManagerReply, ManagerTurn, NextTask, SuggestedTask } from '@/lib/task-ai';

// The conversation with the AI manager. It lives outside the page's components, so an answer on its way
// still arrives after moving to another project. The words last while the tab is open (sessionStorage);
// recordings and pictures only until the page is reloaded.

export type Draft = SuggestedTask & { key: number };
export type Turn = {
  id: string;
  who: 'me' | 'manager';
  text: string;
  at: number;
  /** On its way: a voice note being written down, or the manager answering. */
  state?: 'hearing' | 'thinking' | 'failed';
  error?: string;
  /** Length of a voice note in seconds. */
  voice?: number;
  /** The browser recogniser's other guesses, until Claude has corrected the words. */
  guesses?: string[];
  pictures?: number;
  next?: NextTask[];
  signOff?: { reasons: Record<string, string>; report?: string };
  /** Tasks waiting to be added. */
  drafts?: Draft[];
  adding?: boolean;
};
type Chat = { open: boolean; turns: Turn[]; added: number };
type Media = { audio?: Blob; url?: string; pictures: Picture[] };

const MAX_TURNS = 60;
const HISTORY = 12;
const nothing: Chat = { open: false, turns: [], added: 0 };
let chat = nothing;
let owner = '';
let queue: Promise<void> = Promise.resolve();
let nextKey = 0;
const listeners = new Set<() => void>();
const media = new Map<string, Media>();

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const newId = () => `${Date.now().toString(36)}-${(nextKey++).toString(36)}`;
const storageKey = () => `sq-ai-chat:${owner}`;

function set(change: Partial<Chat>) {
  chat = { ...chat, ...change };
  if (change.turns) try { sessionStorage.setItem(storageKey(), JSON.stringify(chat.turns)); } catch { /* full or blocked: it still works until a reload */ }
  listeners.forEach(listener => listener());
}
export const updateTurn = (id: string, change: Partial<Turn>) => set({ turns: chat.turns.map(turn => (turn.id === id ? { ...turn, ...change } : turn)) });
/** Puts the answer straight after its question, even if more was asked meanwhile. */
function answer(id: string, turn: Omit<Turn, 'id' | 'who' | 'at'>): string | null {
  const place = chat.turns.findIndex(item => item.id === id);
  if (place < 0) return null; // the conversation was cleared
  const added: Turn = { id: newId(), who: 'manager', at: Date.now(), ...turn };
  set({ turns: [...chat.turns.slice(0, place + 1), added, ...chat.turns.slice(place + 1)].slice(-MAX_TURNS) });
  return added.id;
}

export function useChat(): Chat {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, () => chat, () => nothing);
}

export function loadChat(me: string) {
  if (owner === me) return;
  owner = me;
  let turns: Turn[] = [];
  try { turns = JSON.parse(sessionStorage.getItem(storageKey()) ?? '[]'); } catch { /* start afresh */ }
  // Whatever was on its way when the page was reloaded can be sent again, unless it was only a recording.
  chat = { ...nothing, turns: turns.filter(turn => !turn.state || turn.text).map(turn => (turn.state ? { ...turn, state: 'failed', error: 'This wasn’t answered.' } : { ...turn, adding: false })) };
  listeners.forEach(listener => listener());
}

export const setOpen = (open: boolean) => set({ open });
export const mediaOf = (id: string): Media | undefined => media.get(id);
export const waitingTurn = () => chat.turns.findLast(turn => turn.drafts?.length);
export const waitingPictures = () => { const turn = waitingTurn(); return turn ? media.get(turn.id)?.pictures ?? [] : []; };

export function clearChat() {
  for (const item of media.values()) {
    if (item.url) URL.revokeObjectURL(item.url);
    item.pictures.forEach(picture => URL.revokeObjectURL(picture.url));
  }
  media.clear();
  set({ turns: [] });
}

/** What Claude is told an earlier message said, with what was shown under it. */
function forClaude(turn: Turn): ManagerTurn {
  const lines = [turn.text];
  if (turn.pictures) lines.push(`[${plural(turn.pictures, 'picture')}]`);
  if (turn.next?.length) lines.push(`Tasks shown: ${JSON.stringify(turn.next.map(({ id, title }) => ({ id, title })))}`);
  if (turn.drafts?.length) lines.push(`Tasks drafted, not added yet: ${JSON.stringify(turn.drafts.map(({ key: _key, pictures, ...draft }) => ({ ...draft, pictures: pictures.map(place => place + 1) })))}`);
  if (turn.signOff?.report) lines.push(`They have now signed off with this report:\n${turn.signOff.report}`);
  return { role: turn.who === 'me' ? 'user' : 'assistant', text: lines.filter(Boolean).join('\n') };
}

type Message = { text?: string; pictures?: Picture[]; audio?: Blob; voice?: number; guesses?: string[] };

/** Shows the message at once, then sends it. Messages are answered one at a time, in order. */
export function post(projectId: number, { text = '', pictures = [], audio, voice, guesses }: Message) {
  const id = newId();
  media.set(id, { pictures, audio, url: audio && URL.createObjectURL(audio) });
  set({ turns: [...chat.turns, { id, who: 'me' as const, text, at: Date.now(), state: audio || guesses ? 'hearing' as const : 'thinking' as const, voice, guesses, pictures: pictures.length || undefined }].slice(-MAX_TURNS) });
  line(id, projectId);
}
export function retry(id: string, projectId: number) {
  const turn = chat.turns.find(item => item.id === id);
  if (!turn) return;
  updateTurn(id, { state: turn.text ? 'thinking' : 'hearing', error: undefined });
  line(id, projectId);
}
export const removeTurn = (id: string) => set({ turns: chat.turns.filter(turn => turn.id !== id) });

function line(id: string, projectId: number) {
  queue = queue.then(() => send(id, projectId)).catch(error => updateTurn(id, {
    state: 'failed',
    error: error instanceof Error && !(error instanceof TypeError) ? error.message : 'Something went wrong. Check your connection.',
  }));
}

async function send(id: string, projectId: number) {
  const find = () => chat.turns.find(turn => turn.id === id);
  let turn = find();
  if (!turn) return;
  const files = media.get(id);
  if (!turn.text && files?.audio) updateTurn(id, { text: await transcribeNote(projectId, files.audio), state: 'thinking' });
  else if (turn.guesses) updateTurn(id, { text: (await correctSpeechAction(turn.text, turn.guesses, '', projectId).catch(() => null)) ?? turn.text, guesses: undefined, state: 'thinking' });
  turn = find();
  if (!turn) return;

  // Pictures of tasks still waiting go along again, so changing those tasks doesn't lose them.
  const pictures = [...waitingPictures(), ...(files?.pictures ?? [])];
  const before = chat.turns.slice(0, chat.turns.indexOf(turn)).filter(item => !item.state).slice(-HISTORY);
  const body = new FormData();
  body.set('project', String(projectId));
  body.set('text', turn.text);
  body.set('history', JSON.stringify(before.map(forClaude)));
  for (const [index, blob] of (await shrinkPictures(pictures)).entries()) body.append('picture', blob, `picture-${index + 1}.jpg`);
  const response = await fetch('/admin/tasks/ask', { method: 'POST', body });
  const reply = (await response.json().catch(() => ({}))) as Partial<ManagerReply> & { error?: string };
  if (!response.ok || !reply.tasks || !reply.next) throw new Error(reply.error || 'The AI manager couldn’t be reached.');

  updateTurn(id, { state: undefined });
  // Reasons typed into the last report carry over; what was just said wins.
  const typed = chat.turns.findLast(item => item.signOff && !item.signOff.report)?.signOff?.reasons;
  const waiting = waitingTurn();
  const drafts = reply.tasks.map(task => ({ ...task, key: nextKey++ }));
  // A new set of drafts takes the place of the one still waiting.
  if (drafts.length && waiting) updateTurn(waiting.id, { drafts: undefined });
  const answered = answer(id, {
    text: reply.reply ?? '',
    next: reply.next.length ? reply.next : undefined,
    drafts: drafts.length ? drafts : undefined,
    signOff: reply.signOff ? { reasons: { ...typed, ...reply.signOff.reasons } } : undefined,
  });
  if (answered && drafts.length) media.set(answered, { pictures });
  // "Yes, add them": only for tasks that were already on show.
  if (answered && reply.addDrafts && waiting) await addDrafts(drafts.length ? answered : waiting.id, answered);
}

/** Adds the waiting tasks with their pictures, and says so in the chat (under `after`, or their own message). */
export async function addDrafts(id: string, after = id) {
  const turn = chat.turns.find(item => item.id === id);
  const ready = turn?.drafts?.filter(draft => draft.title.trim()) ?? [];
  if (!ready.length || turn?.adding) return;
  updateTurn(id, { adding: true, error: undefined });
  const ids = await addSuggestedTasksAction(ready.map(({ key: _key, ...task }) => task)).catch((): (number | null)[] => []);
  const added = ready.filter((_, index) => ids[index]);
  const left = ready.filter((_, index) => !ids[index]);
  if (!added.length) { updateTurn(id, { adding: false, error: 'The tasks couldn’t be added. Try again.' }); return; }
  const pictures = media.get(id)?.pictures ?? [];
  let lost = 0;
  for (const [index, draft] of ready.entries()) {
    const taskId = ids[index];
    if (!taskId) continue;
    for (const place of draft.pictures) if (pictures[place]) await uploadTaskFile(taskId, pictures[place].file, () => undefined).catch(() => { lost += 1; });
  }
  updateTurn(id, { adding: false, drafts: left.length ? left : undefined });
  answer(after, { text: [
    `Added to the board: ${added.map(task => `“${task.title.trim()}”`).join(', ')}.`,
    left.length && `${plural(left.length, 'task')} couldn’t be added, so try again.`,
    lost && `${plural(lost, 'picture')} couldn’t be attached: drop ${lost === 1 ? 'it' : 'them'} on the card instead.`,
  ].filter(Boolean).join(' ') });
  set({ added: chat.added + 1 });
}
