'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { actorName, hasFullAccess, requireAdmin } from '@/lib/auth';
import { listTeamUsers } from '@/lib/data';
import { getSignoff, saveSignoff, signoffFacts, type Signoff, type SignoffAnswers, type SignoffFacts, type SignoffScope } from '@/lib/signoff';
import { attachmentNames, listTaskNotes } from '@/lib/drive';
import { plainSignoff, TaskAiError, writeSignoff } from '@/lib/task-ai';
import { isDay, isMinutes, projectColours, shareModes, type ShareMode } from '@/lib/task-meta';
import { getImportLink, setImportLink, type ImportLink } from '@/lib/task-import';
import { linkBusy, newLinkToken } from '@/lib/task-links';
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
  setTaskProjectOwner,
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
  const access = await requireAdmin('tasks');
  const id = Number(formData.get('id'));
  if (!isId(id)) redirect('/admin/tasks');
  if (formData.get('confirm') !== 'yes') redirect(`/admin/tasks?project=${id}&error=confirm`);
  await deleteTaskProject(id, await actorName(access));
  refresh();
  redirect('/admin/tasks?done=project_deleted');
}

/** Deletes a project from the list beside the board (its confirmation is on the page). */
export async function removeProjectAction(id: number): Promise<void> {
  const access = await requireAdmin('tasks');
  if (!isId(id)) return;
  await deleteTaskProject(id, await actorName(access));
  refresh();
}

export async function reorderProjectsAction(ids: number[]): Promise<void> {
  await requireAdmin('tasks');
  if (!Array.isArray(ids) || !ids.every(isId) || ids.length > 500) return;
  await reorderTaskProjects(ids);
  refresh();
}

/** Sets who can open the project's client link, and returns the link's token. */
/** Gives the whole project to someone ('' for nobody). */
export async function setProjectOwnerAction(id: number, owner: string): Promise<void> {
  await requireAdmin('tasks');
  const name = text(owner, 80);
  if (!isId(id)) return;
  if (name && name !== 'Admin' && !(await listTeamUsers()).some(user => user.active && user.name === name)) return;
  await setTaskProjectOwner(id, name || null);
  refresh();
}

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

/** The project's import link, for an AI to add finished work with (lib/task-import.ts). */
export async function getImportLinkAction(id: number): Promise<ImportLink | null> {
  await requireAdmin('tasks');
  return isId(id) ? getImportLink(id) : null;
}

/** Makes or replaces the import link, or switches it off. */
export async function setImportLinkAction(id: number, on: boolean): Promise<ImportLink | null> {
  await requireAdmin('tasks');
  return isId(id) ? setImportLink(id, on === true) : null;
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

export type NewTask = { columnId: number; parentId?: number; title: string; notes?: string; assignee?: string; due?: string };

export async function createTaskAction(input: NewTask): Promise<number | null> {
  const access = await requireAdmin('tasks');
  const title = text(input?.title, 200);
  if (!isId(input?.columnId) || !title || (input.parentId !== undefined && !isId(input.parentId))) return null;
  const id = await createTask({
    columnId: input.columnId,
    parentId: input.parentId,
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

/** False if nothing was saved: the task is gone, or a date isn't a real one. */
export async function updateTaskAction(id: number, fields: { title?: string; notes?: string | null; assignee?: string | null; start?: string | null; due?: string | null; minutes?: number | null }): Promise<boolean> {
  await requireAdmin('tasks');
  if (fields.minutes != null && !isMinutes(fields.minutes)) return false;
  if (!isId(id) || [fields.start, fields.due].some(day => day && !isDay(day))) return false;
  const title = fields.title === undefined ? undefined : text(fields.title, 200) || undefined;
  const saved = await updateTask(id, {
    title,
    notes: fields.notes === undefined ? undefined : longText(fields.notes, 4000) || null,
    assignee: fields.assignee === undefined ? undefined : text(fields.assignee, 80) || null,
    startDate: fields.start === undefined ? undefined : fields.start || null,
    dueDate: fields.due === undefined ? undefined : fields.due || null,
    minutes: fields.minutes,
  });
  refresh();
  return saved;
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
  const access = await requireAdmin('tasks');
  if (!isId(id)) return;
  await deleteTask(id, await actorName(access));
  refresh();
}

// --- Comments and attachments ----------------------------------------------------------------------

export async function getTaskDetailAction(id: number): Promise<{ comments: TaskComment[]; attachments: TaskAttachment[]; driveNotes: { id: number; title: string; by: string; at: string }[] }> {
  await requireAdmin('tasks');
  if (!isId(id)) return { comments: [], attachments: [], driveNotes: [] };
  const [comments, attachments, driveNotes] = await Promise.all([listTaskComments(id), listTaskAttachments(id), listTaskNotes(id)]);
  const names = attachments.length ? await attachmentNames(id) : new Map<number, string>();
  return { comments, attachments: attachments.map(file => ({ ...file, drive_name: names.get(file.id) })), driveNotes };
}

/** The attachments' names in the drive, which follow the task's title and project. */
export async function attachmentNamesAction(id: number): Promise<Record<number, string>> {
  await requireAdmin('tasks');
  return isId(id) ? Object.fromEntries(await attachmentNames(id)) : {};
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
  const access = await requireAdmin('tasks');
  if (!isId(id)) return;
  await deleteTaskAttachment(id, await actorName(access));
  refresh();
}

// --- Sign-off reports ------------------------------------------------------------------------------

const MIN_REASON = 3;

async function signer(scope: SignoffScope) {
  const access = await requireAdmin('tasks');
  // Only the site admin and Administrators report on everyone.
  return { author: await actorName(access), scope: scope === 'team' && hasFullAccess(access) ? 'team' as const : 'mine' as const };
}

const answersOf = (answers: SignoffAnswers): SignoffAnswers => ({
  note: longText(answers?.note, 1000),
  reasons: Object.fromEntries(Object.entries(answers?.reasons ?? {}).slice(0, 300).map(([id, reason]) => [id, text(reason, 400)])),
});

/** Today's work, and the report already signed off today if there is one. */
export async function startSignoffAction(wanted: SignoffScope): Promise<{ facts: SignoffFacts; saved: Signoff | null }> {
  const { author, scope } = await signer(wanted);
  const saved = await getSignoff((await signoffFacts(author, scope)).day, author, scope);
  // Reasons already given today are filled in again.
  const reasons = Object.fromEntries((saved?.facts.due ?? []).map(task => [String(task.id), task.reason]));
  return { facts: await signoffFacts(author, scope, { reasons, note: saved?.facts.note ?? '' }), saved };
}

// In a personal report every unfinished due task needs a reason; for the team they're optional.
const missingReason = (facts: SignoffFacts) => facts.scope === 'mine' && facts.due.some(task => task.reason.length < MIN_REASON);

/** Has Claude write the summary. Nothing is saved yet. If Claude can't be used, a plain one is made from the counts. */
export async function writeSignoffAction(wanted: SignoffScope, answers: SignoffAnswers): Promise<{ facts?: SignoffFacts; summary?: string; notice?: string; error?: string }> {
  const { author, scope } = await signer(wanted);
  const facts = await signoffFacts(author, scope, answersOf(answers));
  if (missingReason(facts)) return { facts, error: 'Give a reason for each task that was due.' };
  if (linkBusy(`signoff:${author}`, 40)) return { facts, summary: plainSignoff(facts), notice: 'That’s a lot of reports in an hour, so this one is a plain summary.' };
  try {
    return { facts, summary: await writeSignoff(facts) };
  } catch (error) {
    if (!(error instanceof TaskAiError)) throw error;
    return { facts, summary: plainSignoff(facts), notice: `${error.message} Here’s a plain summary instead.` };
  }
}

/** Signs off the day. The task lists are read from the board again, so only the words come from the browser. */
export async function saveSignoffAction(wanted: SignoffScope, answers: SignoffAnswers, summary: string): Promise<{ error?: string }> {
  const { author, scope } = await signer(wanted);
  const words = longText(summary, 6000);
  if (!words) return { error: 'The summary is empty.' };
  const facts = await signoffFacts(author, scope, answersOf(answers));
  if (missingReason(facts)) return { error: 'Another task is due now. Go back and give a reason for it.' };
  await saveSignoff(facts, words);
  revalidatePath('/admin', 'layout');
  return {};
}
