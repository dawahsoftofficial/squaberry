'use server';

import { revalidatePath } from 'next/cache';
import { actorName, requireAdmin } from '@/lib/auth';
import { TaskAiError, correctSpeech, suggestTasks, type SuggestedTask } from '@/lib/task-ai';
import { countNoteTasks, createTaskNote, deleteTaskNote, getTaskNote, listTaskNotes, updateTaskNote, type TaskNote } from '@/lib/task-notes';
import { createTask, ensureColumns, listTaskColumns, listTaskProjects } from '@/lib/tasks';
import { overLimit, transcribeReady, vocabulary } from '@/lib/task-voice';
import { MAX_NOTE_LENGTH } from '@/lib/task-meta';

// Voice notes on the Tasks page. Each action checks access to the Tasks section itself.

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const noteText = (value: unknown) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTE_LENGTH);

/** Corrects misheard words. Null means "use them as heard". Nothing is saved. */
export async function correctSpeechAction(heard: string, guesses: string[], before: string, projectId: number): Promise<string | null> {
  const access = await requireAdmin('tasks');
  const words = noteText(heard);
  if (!words || !isId(projectId) || overLimit(await actorName(access))) return null;
  const others = (Array.isArray(guesses) ? guesses : []).slice(0, 60).map(guess => String(guess).slice(0, 400));
  const text = await correctSpeech(words, others, String(before ?? ''), await vocabulary(projectId), !transcribeReady());
  return text ? text.slice(0, MAX_NOTE_LENGTH) : null;
}

export async function listNotesAction(): Promise<TaskNote[]> {
  await requireAdmin('tasks');
  return listTaskNotes();
}

/** Saves a note: a new one, or new wording for the one being edited. */
async function store(noteId: number | null, body: string, author: string, projectId: number | null): Promise<TaskNote | null> {
  if (isId(noteId) && (await getTaskNote(noteId))) {
    await updateTaskNote(noteId, body);
    return getTaskNote(noteId);
  }
  const known = isId(projectId) && (await listTaskProjects()).some(project => project.id === projectId);
  return createTaskNote(body, author, known ? projectId : null);
}

export async function saveNoteAction(noteId: number | null, text: string, projectId: number | null): Promise<TaskNote | null> {
  const access = await requireAdmin('tasks');
  const body = noteText(text);
  return body ? store(noteId, body, await actorName(access), projectId) : null;
}

export async function deleteNoteAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (isId(id)) await deleteTaskNote(id);
}

export type SuggestResult = { note: TaskNote | null; tasks: SuggestedTask[]; error?: string };

/** Saves the note first (so nothing said is lost), then asks Claude for the tasks in it. */
export async function suggestTasksAction(noteId: number | null, text: string, projectId: number): Promise<SuggestResult> {
  const access = await requireAdmin('tasks');
  const body = noteText(text);
  if (!body || !isId(projectId)) return { note: null, tasks: [], error: 'Say or type something first.' };
  const speaker = await actorName(access);
  const note = await store(noteId, body, speaker, projectId);
  if (overLimit(speaker)) return { note, tasks: [], error: 'That’s a lot of notes this hour. This one is saved; make its tasks a little later.' };
  const { projects, people, names, titles } = await vocabulary(projectId);
  if (!projects.some(project => project.id === projectId)) return { note, tasks: [], error: 'That project no longer exists. Reload the page.' };
  try {
    return { note, tasks: await suggestTasks(body, { projects, currentProjectId: projectId, people, speaker, names, titles }) };
  } catch (error) {
    if (error instanceof TaskAiError) return { note, tasks: [], error: error.message };
    throw error;
  }
}

/** Adds the reviewed tasks, each to the first open column of its project. Returns how many went in. */
export async function addSuggestedTasksAction(noteId: number | null, tasks: SuggestedTask[]): Promise<number> {
  const access = await requireAdmin('tasks');
  if (!Array.isArray(tasks) || !tasks.length || tasks.length > 30) return 0;
  const createdBy = await actorName(access);
  const projectIds = new Set((await listTaskProjects()).map(project => project.id));
  const columnFor = new Map<number, number>();
  let added = 0;
  // New cards go to the top of a column, so adding them last to first keeps the note's order.
  for (const task of [...tasks].reverse()) {
    const title = String(task?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!title || !projectIds.has(task.projectId)) continue;
    if (!columnFor.has(task.projectId)) {
      await ensureColumns(task.projectId);
      const columns = await listTaskColumns(task.projectId);
      const column = columns.find(item => !item.is_done) ?? columns[0];
      if (column) columnFor.set(task.projectId, column.id);
    }
    const columnId = columnFor.get(task.projectId);
    if (!columnId) continue;
    const id = await createTask({
      columnId,
      title,
      notes: String(task.notes ?? '').trim().slice(0, 4000) || null,
      assignee: String(task.assignee ?? '').trim().slice(0, 80) || null,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(task.due ?? '')) ? task.due : null,
      createdBy,
    });
    if (id) added += 1;
  }
  if (added && isId(noteId)) await countNoteTasks(noteId, added);
  revalidatePath('/admin/tasks');
  return added;
}
