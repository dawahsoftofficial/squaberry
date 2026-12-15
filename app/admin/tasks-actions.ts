'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { actorName, requireAdmin } from '@/lib/auth';
import { projectColours } from '@/lib/task-meta';
import {
  createTask,
  createTaskProject,
  deleteTask,
  deleteTaskProject,
  isTaskStatus,
  moveTask,
  renameTaskProject,
  updateTask,
  type TaskStatus,
} from '@/lib/tasks';

// Task manager actions. Every one checks access to the Tasks section itself.

const text = (formData: FormData, key: string, max: number) => String(formData.get(key) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const idOf = (formData: FormData, key = 'id') => {
  const value = Number(formData.get(key));
  return Number.isInteger(value) && value > 0 ? value : null;
};
const colourOf = (formData: FormData) => {
  const value = String(formData.get('colour') ?? '');
  return (projectColours as readonly string[]).includes(value) ? value : projectColours[0];
};
const dateOf = (formData: FormData) => {
  const value = String(formData.get('due') ?? '');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

function refresh() {
  revalidatePath('/admin/tasks');
}

export async function createProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const name = text(formData, 'name', 80);
  if (!name) redirect('/admin/tasks?error=name');
  const id = await createTaskProject(name, colourOf(formData));
  refresh();
  redirect(`/admin/tasks?project=${id}`);
}

export async function saveProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const id = idOf(formData);
  const name = text(formData, 'name', 80);
  if (id && name) await renameTaskProject(id, name, colourOf(formData));
  refresh();
  redirect(`/admin/tasks?project=${id ?? ''}`);
}

export async function deleteProjectAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const id = idOf(formData);
  if (!id) redirect('/admin/tasks');
  if (formData.get('confirm') !== 'yes') redirect(`/admin/tasks?project=${id}&error=confirm`);
  await deleteTaskProject(id);
  refresh();
  redirect('/admin/tasks?done=project_deleted');
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const access = await requireAdmin('tasks');
  const projectId = idOf(formData, 'project');
  const title = text(formData, 'title', 200);
  const status = formData.get('status');
  if (!projectId || !title || !isTaskStatus(status)) return;
  await createTask({ projectId, title, status, assignee: null, dueDate: null, createdBy: await actorName(access) });
  refresh();
}

export async function updateTaskAction(formData: FormData): Promise<void> {
  await requireAdmin('tasks');
  const id = idOf(formData);
  const title = text(formData, 'title', 200);
  if (!id || !title) return;
  const notes = String(formData.get('notes') ?? '').trim().slice(0, 4000) || null;
  await updateTask(id, { title, notes, assignee: text(formData, 'assignee', 80) || null, dueDate: dateOf(formData) });
  refresh();
}

/** Called from the board when a card is dropped (or moved with its arrow buttons). */
export async function moveTaskAction(id: number, status: TaskStatus, index: number): Promise<void> {
  await requireAdmin('tasks');
  if (!Number.isInteger(id) || id < 1 || !isTaskStatus(status) || !Number.isInteger(index) || index < 0) return;
  await moveTask(id, status, index);
  refresh();
}

export async function deleteTaskAction(id: number): Promise<void> {
  await requireAdmin('tasks');
  if (!Number.isInteger(id) || id < 1) return;
  await deleteTask(id);
  refresh();
}
