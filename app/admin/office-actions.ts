'use server';

import { revalidatePath } from 'next/cache';
import { actorName, requireAdmin } from '@/lib/auth';
import { officeState, ownTask, saveOfficePerson, type OfficeState } from '@/lib/office';
import { cleanLook, isRoom } from '@/lib/office-live/layout.mjs';
import { listTaskColumns, moveTask } from '@/lib/tasks';

// The Squaberry Office. Anyone who can open Tasks can use it; each action checks that itself.

export async function saveOfficeAction(room: string | null, look: unknown): Promise<{ state?: OfficeState; error?: string }> {
  const access = await requireAdmin('tasks');
  try {
    const saved = await saveOfficePerson(access, typeof room === 'string' && isRoom(room) ? room : null, cleanLook(look));
    return { state: await officeState(access), error: saved ? undefined : 'Someone has just taken that room. Pick another.' };
  } catch (error) {
    console.error('The office could not be saved:', error instanceof Error ? error.message : error);
    return { error: 'That couldn’t be saved. Try again in a moment.' };
  }
}

/** Ticks one of your own tasks, or puts it back in the column it came from. Returns the column it left. */
export async function tickOfficeTaskAction(taskId: number, done: boolean, backTo?: number): Promise<{ from?: number; error?: string }> {
  const access = await requireAdmin('tasks');
  try {
    const task = Number.isInteger(taskId) && taskId > 0 ? await ownTask(taskId, await actorName(access)) : null;
    if (!task) return { error: 'That task isn’t yours any more.' };
    const columns = await listTaskColumns(task.projectId);
    const to = done ? columns.find(column => column.is_done) : (columns.find(column => column.id === backTo && !column.is_done) ?? columns.find(column => !column.is_done));
    if (!to) return { error: done ? 'This project has no column for finished work.' : 'This project has no open column.' };
    if (columns.find(column => column.id === task.columnId)?.is_done !== to.is_done) await moveTask(taskId, to.id, 0);
    revalidatePath('/admin/tasks');
    return { from: task.columnId };
  } catch (error) {
    console.error('The task could not be ticked:', error instanceof Error ? error.message : error);
    return { error: 'That couldn’t be saved. Try again in a moment.' };
  }
}
