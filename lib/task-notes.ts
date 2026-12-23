import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { db } from './db';

// Voice notes on the Tasks page: what was said (or typed), kept so it can be turned into tasks at any
// time. Only the text is stored, never the audio.

type Row<T> = T & RowDataPacket;
export type TaskNote = { id: number; project_id: number | null; body: string; author: string; tasks_added: number; created_at: string };

const columns = 'id, project_id, body, author, tasks_added, created_at';

export async function listTaskNotes(limit = 30): Promise<TaskNote[]> {
  const [rows] = await db().query<Row<TaskNote>[]>(`SELECT ${columns} FROM task_notes ORDER BY id DESC LIMIT ?`, [limit]);
  return rows;
}

export async function getTaskNote(id: number): Promise<TaskNote | null> {
  const [rows] = await db().execute<Row<TaskNote>[]>(`SELECT ${columns} FROM task_notes WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

export async function createTaskNote(body: string, author: string, projectId: number | null): Promise<TaskNote | null> {
  const [result] = await db().execute<ResultSetHeader>('INSERT INTO task_notes (project_id, body, author) VALUES (?, ?, ?)', [projectId, body, author]);
  return getTaskNote(result.insertId);
}

export async function updateTaskNote(id: number, body: string): Promise<void> {
  await db().execute('UPDATE task_notes SET body = ? WHERE id = ?', [body, id]);
}

export async function countNoteTasks(id: number, added: number): Promise<void> {
  await db().execute('UPDATE task_notes SET tasks_added = tasks_added + ? WHERE id = ?', [added, id]);
}

export async function deleteTaskNote(id: number): Promise<void> {
  await db().execute('DELETE FROM task_notes WHERE id = ?', [id]);
}
