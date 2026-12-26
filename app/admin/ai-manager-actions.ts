'use server';

import { revalidatePath } from 'next/cache';
import { actorName, requireAdmin } from '@/lib/auth';
import { correctSpeech, type SuggestedTask } from '@/lib/task-ai';
import { createTask, ensureColumns, listTaskColumns, listTaskProjects } from '@/lib/tasks';
import { overLimit, transcribeReady, vocabulary } from '@/lib/task-voice';
import { MAX_NOTE_LENGTH } from '@/lib/task-meta';

// The AI manager on the Tasks page (messages go through /admin/tasks/ask, which takes pictures too).
// Each action checks access to the Tasks section itself.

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

/**
 * Adds the reviewed tasks, each to the first open column of its project. Returns their ids in
 * the same order, null for any that couldn't be added.
 */
export async function addSuggestedTasksAction(tasks: SuggestedTask[]): Promise<(number | null)[]> {
  const access = await requireAdmin('tasks');
  if (!Array.isArray(tasks) || !tasks.length || tasks.length > 30) return [];
  const createdBy = await actorName(access);
  const projectIds = new Set((await listTaskProjects()).map(project => project.id));
  const columnFor = new Map<number, number>();
  const ids: (number | null)[] = tasks.map(() => null);
  // New cards go to the top of a column, so adding them last to first keeps their order.
  for (const [index, task] of [...tasks.entries()].reverse()) {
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
    ids[index] = await createTask({
      columnId,
      title,
      notes: String(task.notes ?? '').trim().slice(0, 4000) || null,
      assignee: String(task.assignee ?? '').trim().slice(0, 80) || null,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(task.due ?? '')) ? task.due : null,
      createdBy,
    });
  }
  revalidatePath('/admin/tasks');
  return ids;
}
