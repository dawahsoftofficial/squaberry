'use server';

import { linkBusy } from '@/lib/task-links';
import { clientName } from '@/lib/task-meta';
import { openSharedProject, sharedComments, type SharedComment } from '@/lib/task-share';
import { addTaskComment, createTask, getTaskProjectId, isCard, listTaskColumns, moveTask, updateTask } from '@/lib/tasks';

// Changes a client makes through a project's link. There's no sign-in, so every action looks the link up
// again: it must still be open, allow changes, and own the task being touched. Clients can add, edit, move
// and comment, but never delete, assign people or reach another project.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const closed = { ok: false as const, error: 'This link can’t be used to make changes any more. Ask us for a new one.' };
const failed = { ok: false as const, error: 'That couldn’t be saved. Check your connection and try again.' };

const line = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const block = (value: unknown, max: number) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
function date(value: unknown): string | null {
  const text = String(value ?? '');
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  return parsed && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text) ? text : null;
}

/** The project, if this link may change it (and the task, when given, is one of its own). */
async function editable(token: string, taskId?: number) {
  const project = await openSharedProject(token);
  if (project?.share_mode !== 'edit') return null;
  if (taskId !== undefined && (!isId(taskId) || (await getTaskProjectId(taskId)) !== project.id || !(await isCard(taskId)))) return null;
  return project;
}

async function change<T extends object>(token: string, taskId: number | undefined, work: (projectId: number) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const project = await editable(token, taskId);
    if (!project) return closed;
    if (linkBusy(`project:${project.id}`, 300)) return { ok: false, error: 'There have been a lot of changes this hour. Try again a little later.' };
    return await work(project.id);
  } catch (error) {
    console.error('A client’s change failed:', error instanceof Error ? error.message : error);
    return failed;
  }
}

export async function addSharedTaskAction(token: string, input: { title: string; notes: string; due: string; name: string }): Promise<Result> {
  return change(token, undefined, async projectId => {
    const title = line(input?.title, 200);
    if (!title) return { ok: false, error: 'Say what needs doing first.' };
    const columns = await listTaskColumns(projectId);
    const column = columns.find(item => !item.is_done) ?? columns[0];
    if (!column) return failed;
    await createTask({ columnId: column.id, title, notes: block(input.notes, 4000) || null, assignee: null, dueDate: date(input.due), createdBy: clientName(line(input.name, 60)) });
    return { ok: true };
  });
}

export async function saveSharedTaskAction(token: string, id: number, fields: { title?: string; notes?: string; due?: string; columnId?: number }): Promise<Result> {
  return change(token, id, async () => {
    await updateTask(id, {
      title: fields?.title === undefined ? undefined : line(fields.title, 200) || undefined,
      notes: fields?.notes === undefined ? undefined : block(fields.notes, 4000) || null,
      dueDate: fields?.due === undefined ? undefined : date(fields.due),
    });
    // moveTask ignores a column that belongs to another project.
    if (isId(fields?.columnId)) await moveTask(id, fields.columnId, 0);
    return { ok: true };
  });
}

export async function addSharedCommentAction(token: string, id: number, input: { body: string; name: string }): Promise<Result<{ comments: SharedComment[] }>> {
  return change<{ comments: SharedComment[] }>(token, id, async () => {
    const body = block(input?.body, 4000);
    if (!body) return { ok: false, error: 'Write a comment first.' };
    await addTaskComment(id, clientName(line(input.name, 60)), body, true);
    return { ok: true, comments: await sharedComments(id) };
  });
}

/** The comments a client can see on a task. Works on view-only links too. */
export async function getSharedCommentsAction(token: string, id: number): Promise<SharedComment[]> {
  const project = await openSharedProject(token);
  if (!project || !isId(id) || (await getTaskProjectId(id)) !== project.id || !(await isCard(id))) return [];
  return sharedComments(id);
}
