'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { actorName, requireAdmin } from '@/lib/auth';
import { deletePrivateObject } from '@/lib/spaces';
import { projectColours, shareModes, type ShareMode } from '@/lib/task-meta';
import { newLinkToken } from '@/lib/task-links';
import {
  addTaskComment,
  createTask,
  createTaskColumn,
  createTaskProject,
  deleteTask,
  deleteTaskAttachment,
  deleteTaskColumn,
  deleteTaskComment,
  deleteTaskProject,
  getTaskProjectId,
  listTaskAttachments,
  listTaskColumns,
  listTaskComments,
  moveTask,
  moveTaskToProject,
  renameTaskProject,
  reorderTaskColumns,
  reorderTaskProjects,
  replaceProjectToken,
  setProjectShare,
  updateTask,
  updateTaskColumn,
  type TaskAttachment,
  type TaskColumn,
  type TaskComment,
} from '@/lib/tasks';

// Task manager actions. Every one checks access to the Tasks section itself. The board calls most of
// them directly (with plain values) and keeps its own copy of the cards, so they return what it needs.

const text = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (value: unknown, max: number) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const colourOf = (value: unknown) => ((projectColours as readonly string[]).includes(String(value)) ? String(value) : projectColours[0]);
const dateOf = (value: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) ? String(value) : null);

function refresh() {
  revalidatePath('/admin/tasks');
}

async function removeFiles(keys: string[]) {
  await Promise.all(keys.map(key => deletePrivateObject(key).catch(error => console.error('Could not delete task file:', key, error instanceof Error ? error.message : error))));
}

// --- Projects ------------------------------------------------------------------------------------

export async function createProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const name = text(formData.get('name'), 80);
  if (!name) redirect('/admin/tasks?error=name');
  const id = await createTaskProject(name, colourOf(formData.get('colour')));
  refresh();
  redirect(`/admin/tasks?project=${id}`);
}

export async function saveProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const id = Number(formData.get('id'));
  const name = text(formData.get('name'), 80);
  if (isId(id) && name) await renameTaskProject(id, name, colourOf(formData.get('colour')));
  refresh();
  redirect(`/admin/tasks?project=${isId(id) ? id : ''}`);
}

export async function deleteProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const id = Number(formData.get('id'));
  if (!isId(id)) redirect('/admin/tasks');
  if (formData.get('confirm') !== 'yes') redirect(`/admin/tasks?project=${id}&error=confirm`);
  await removeFiles(await deleteTaskProject(id));
  refresh();
  redirect('/admin/tasks?done=project_deleted');
}

/** Deletes a project from the list beside the board (its confirmation is on the page). */
export async function removeProjectAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  await removeFiles(await deleteTaskProject(id));
  refresh();
}

export async function reorderProjectsAction(ids: number[]): Promise<void> {
  await requireAdmin('tasks');
  if (!Array.isArray(ids) || !ids.every(isId) || ids.length > 500) return;
  await reorderTaskProjects(ids);
  refresh();
}

/** Sets who can open the project's client link, and returns the link's token. */
export async function setProjectShareAction(id: number, mode: ShareMode): Promise<string | null> {
  await requireAdmin('tasks');
  if (!isId(id) || !shareModes.includes(mode)) return null;
  const token = await setProjectShare(id, mode, newLinkToken());
  refresh();
  return token;
}

/** Replaces the client link, so the old one stops working. */
export async function replaceProjectLinkAction(id: number): Promise<string | null> {
  await requireAdmin('tasks');
  if (!isId(id)) return null;
  const token = newLinkToken();
  await replaceProjectToken(id, token);
  refresh();
  return token;
}

// --- Columns -------------------------------------------------------------------------------------

export async function createColumnAction(projectId: number, name: string): Promise<TaskColumn | null> {
  await requireAdmin('tasks');
  const clean = text(name, 40);
  if (!isId(projectId) || !clean) return null;
  const column = await createTaskColumn(projectId, clean);
  refresh();
  return column;
}

export async function updateColumnAction(id: number, fields: { name?: string; isDone?: boolean }): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  const name = fields.name === undefined ? undefined : text(fields.name, 40) || undefined;
  await updateTaskColumn(id, { name, isDone: typeof fields.isDone === 'boolean' ? fields.isDone : undefined });
  refresh();
}

export async function reorderColumnsAction(projectId: number, ids: number[]): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(projectId) || !Array.isArray(ids) || !ids.every(isId) || ids.length > 100) return;
  await reorderTaskColumns(projectId, ids);
  refresh();
}

export async function deleteColumnAction(id: number): Promise<boolean> {
  await requireAdmin('tasks');
  if (!isId(id)) return false;
  const deleted = await deleteTaskColumn(id);
  refresh();
  return deleted;
}

// --- Tasks ---------------------------------------------------------------------------------------

export type NewTask = { columnId: number; title: string; notes?: string; assignee?: string; due?: string };

export async function createTaskAction(input: NewTask): Promise<number | null> {
  const access = await requireAdmin('tasks');
  const title = text(input?.title, 200);
  if (!isId(input?.columnId) || !title) return null;
  const id = await createTask({
    columnId: input.columnId,
    title,
    notes: longText(input.notes, 4000) || null,
    assignee: text(input.assignee, 80) || null,
    dueDate: dateOf(input.due),
    createdBy: await actorName(access),
  });
  refresh();
  return id;
}

/** Moves a task to its project's first column that counts as done. */
export async function finishTaskAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  const projectId = isId(id) ? await getTaskProjectId(id) : null;
  const done = projectId ? (await listTaskColumns(projectId)).find(column => column.is_done) : null;
  if (!done) throw new Error('This project has no column for finished work.');
  await moveTask(id, done.id, 0);
  refresh();
}

export async function updateTaskAction(id: number, fields: { title?: string; notes?: string | null; assignee?: string | null; due?: string | null }): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  const title = fields.title === undefined ? undefined : text(fields.title, 200) || undefined;
  await updateTask(id, {
    title,
    notes: fields.notes === undefined ? undefined : longText(fields.notes, 4000) || null,
    assignee: fields.assignee === undefined ? undefined : text(fields.assignee, 80) || null,
    dueDate: fields.due === undefined ? undefined : dateOf(fields.due),
  });
  refresh();
}

export async function moveTaskAction(id: number, columnId: number, index: number): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id) || !isId(columnId) || !Number.isInteger(index) || index < 0) return;
  await moveTask(id, columnId, index);
  refresh();
}

export async function moveTaskToProjectAction(id: number, projectId: number): Promise<boolean> {
  await requireAdmin('tasks');
  if (!isId(id) || !isId(projectId)) return false;
  const moved = await moveTaskToProject(id, projectId);
  refresh();
  return moved;
}

export async function deleteTaskAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  await removeFiles(await deleteTask(id));
  refresh();
}

// --- Comments and attachments ----------------------------------------------------------------------

export async function getTaskDetailAction(id: number): Promise<{ comments: TaskComment[]; attachments: TaskAttachment[] }> {
  await requireAdmin('tasks');
  if (!isId(id)) return { comments: [], attachments: [] };
  const [comments, attachments] = await Promise.all([listTaskComments(id), listTaskAttachments(id)]);
  return { comments, attachments };
}

export async function addCommentAction(taskId: number, body: string, forClient = false): Promise<TaskComment | null> {
  const access = await requireAdmin('tasks');
  const clean = longText(body, 4000);
  if (!isId(taskId) || !clean) return null;
  const comment = await addTaskComment(taskId, await actorName(access), clean, forClient === true);
  refresh();
  return comment;
}

export async function deleteCommentAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  await deleteTaskComment(id);
  refresh();
}

export async function deleteAttachmentAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (!isId(id)) return;
  const key = await deleteTaskAttachment(id);
  if (key) await removeFiles([key]);
  refresh();
}
