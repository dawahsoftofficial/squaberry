import 'server-only';
import { looksLikeToken } from './task-links';
import { isClientName } from './task-meta';
import { countClientComments, getSharedProject, listTaskColumns, listTaskComments, listTasks } from './tasks';

// What a client sees through a project's link (/project/<token>). Only what's picked out here leaves the
// server: no files, no child tasks, no comments the team hasn't marked for the client, and no other projects.

export type SharedCard = { id: number; columnId: number; title: string; notes: string; due: string | null; person: string; fromClient: boolean; comments: number };
export type SharedColumn = { id: number; name: string; done: boolean };
export type SharedBoard = { name: string; colour: string; canEdit: boolean; columns: SharedColumn[]; cards: SharedCard[] };
export type SharedComment = { id: number; author: string; body: string; at: string };

// "Admin" is the team's shared login, which means nothing to a client.
const personName = (name: string | null) => (name === 'Admin' ? 'Squaberry' : name ?? '');

export async function openSharedProject(token: string) {
  return looksLikeToken(token) ? getSharedProject(token) : null;
}

export async function sharedBoard(token: string): Promise<SharedBoard | null> {
  const project = await openSharedProject(token);
  if (!project) return null;
  const [columns, tasks, comments] = await Promise.all([listTaskColumns(project.id), listTasks(project.id), countClientComments(project.id)]);
  return {
    name: project.name,
    colour: project.colour,
    canEdit: project.share_mode === 'edit',
    columns: columns.map(column => ({ id: column.id, name: column.name, done: Boolean(column.is_done) })),
    cards: tasks.filter(task => !task.parent_id).map(task => ({
      id: task.id, columnId: task.column_id, title: task.title, notes: task.notes ?? '', due: task.due_date,
      person: personName(task.assignee), fromClient: isClientName(task.created_by), comments: comments.get(task.id) ?? 0,
    })),
  };
}

export async function sharedComments(taskId: number): Promise<SharedComment[]> {
  return (await listTaskComments(taskId))
    .filter(comment => comment.for_client)
    .map(comment => ({ id: comment.id, author: personName(comment.author), body: comment.body, at: new Date(comment.created_at).toISOString() }));
}
