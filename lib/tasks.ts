import 'server-only';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { db } from './db';
import { binAttachment, binProject, binTask } from './drive';
import type { ShareMode } from './task-meta';

// Task manager SQL: projects, their board columns, the cards (ordered by `position` within a column),
// comments and attachments. tasks.status is kept in step with the three default columns so older
// code that only knows status still shows cards in a sensible place.

type Row<T> = T & RowDataPacket;
export type LegacyStatus = 'todo' | 'doing' | 'done';

export type TaskProject = { id: number; name: string; colour: string; is_inbox: number; share_mode: ShareMode; share_token: string | null; owner: string | null; /** Finished columns don't count; child tasks do. */ open_tasks: number; total_tasks: number; /** Made in the last day. */ is_new: boolean };
export type TaskColumn = { id: number; project_id: number; name: string; is_done: number; legacy_status: LegacyStatus | null };
export type Task = {
  id: number;
  project_id: number;
  column_id: number;
  /** Set on a child task: the card it sits under. Children never have children. */
  parent_id: number | null;
  title: string;
  notes: string | null;
  position: number;
  assignee: string | null;
  /** When it's planned to start. None means the day it was added. Never after the due date; clients don't see it. */
  start_date: string | null;
  due_date: string | null;
  created_by: string;
  created_at: string;
  comment_count: number;
  attachment_count: number;
  /** Set when it was made from a forwarded email (lib/email-tasks.ts). */
  email_id?: number | null;
  /** Time spent, for work reports. None means nobody has said. Clients don't see it on their board. */
  minutes?: number | null;
  /** An AI worked the time out and nobody has checked it yet. */
  minutes_estimated?: number;
};
export type TaskComment = { id: number; task_id: number; author: string; body: string; for_client: number; created_at: string };
export type TaskAttachment = { id: number; task_id: number; name: string; mime: string; size: number; uploaded_by: string; created_at: string; /** Its name in the drive (project_task_original.ext). */ drive_name?: string };

// --- Projects ------------------------------------------------------------------------------------

export async function listTaskProjects(): Promise<TaskProject[]> {
  const [rows] = await db().query<Row<TaskProject>[]>(
    `SELECT p.id, p.name, p.colour, p.is_inbox, p.share_mode, p.share_token, p.owner, p.created_at > NOW() - INTERVAL 1 DAY AS is_new,
       (SELECT COUNT(*) FROM tasks t JOIN task_columns c ON c.id = t.column_id WHERE t.project_id = p.id AND c.is_done = 0) AS open_tasks,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS total_tasks
     FROM task_projects p ORDER BY p.is_inbox, p.sort_order, p.id`,
  );
  return rows.map(row => ({ ...row, open_tasks: Number(row.open_tasks), total_tasks: Number(row.total_tasks), is_new: Boolean(row.is_new) }));
}

export async function createTaskProject(name: string, colour: string): Promise<number> {
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO task_projects (name, colour, sort_order) SELECT ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM task_projects',
    [name, colour],
  );
  await ensureColumns(result.insertId);
  return result.insertId;
}

export async function renameTaskProject(id: number, name: string, colour: string): Promise<void> {
  await db().execute('UPDATE task_projects SET name = ?, colour = ? WHERE id = ? AND is_inbox = 0', [name, colour, id]);
}

/** Who looks after the whole project (its tasks can still belong to anyone). */
export async function setTaskProjectOwner(id: number, owner: string | null): Promise<void> {
  await db().execute('UPDATE task_projects SET owner = ? WHERE id = ? AND is_inbox = 0', [owner, id]);
}

export async function reorderTaskProjects(ids: number[]): Promise<void> {
  // One statement, so the new order is saved before anyone can reload the page.
  if (ids.length) await db().query('UPDATE task_projects SET sort_order = FIELD(id, ?) WHERE id IN (?)', [ids, ids]);
}

/** Deletes a project (columns, tasks and comments cascade). Its files and notes go to the drive's bin first. */
export async function deleteTaskProject(id: number, by: string): Promise<void> {
  await inTransaction(async connection => {
    const [found] = await connection.execute<RowDataPacket[]>('SELECT id FROM task_projects WHERE id = ? AND is_inbox = 0 FOR UPDATE', [id]);
    if (!found[0]) return;
    await binProject(connection, id, by);
    await connection.execute('DELETE FROM task_projects WHERE id = ?', [id]);
  });
}

async function inTransaction(work: (connection: PoolConnection) => Promise<void>): Promise<void> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    await work(connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** The "No project" board, for tasks that don't belong anywhere yet (it can't be renamed, shared or deleted). */
export async function inboxProjectId(): Promise<number> {
  const find = async () => (await db().query<Row<{ id: number }>[]>('SELECT id FROM task_projects WHERE is_inbox = 1 ORDER BY id LIMIT 1'))[0][0]?.id;
  const existing = await find();
  if (existing) return existing;
  await db().query("INSERT INTO task_projects (name, colour, is_inbox) SELECT 'No project', '#ffd28a', 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM task_projects WHERE is_inbox = 1)");
  const id = await find();
  if (!id) throw new Error('The "No project" board could not be made.');
  return id;
}

// --- Client links (/project/<token>) -------------------------------------------------------------

/** Sets who can open the client link. The link stays the same when a project is made private and shared again. */
export async function setProjectShare(id: number, mode: ShareMode, spareToken: string): Promise<string | null> {
  await db().execute(
    'UPDATE task_projects SET share_token = COALESCE(share_token, ?), share_mode = ? WHERE id = ? AND is_inbox = 0',
    [mode === 'private' ? null : spareToken, mode, id],
  );
  const [rows] = await db().execute<Row<{ share_token: string | null }>[]>('SELECT share_token FROM task_projects WHERE id = ?', [id]);
  return rows[0]?.share_token ?? null;
}

/** Gives the project a new link, so the old one stops working. */
export async function replaceProjectToken(id: number, token: string): Promise<void> {
  await db().execute('UPDATE task_projects SET share_token = ? WHERE id = ? AND is_inbox = 0', [token, id]);
}

/** The project behind a client link, unless it's private. */
export async function getSharedProject(token: string): Promise<{ id: number; name: string; colour: string; share_mode: 'view' | 'edit' } | null> {
  const [rows] = await db().execute<Row<{ id: number; name: string; colour: string; share_mode: 'view' | 'edit' }>[]>(
    "SELECT id, name, colour, share_mode FROM task_projects WHERE share_token = ? AND share_mode <> 'private' AND is_inbox = 0",
    [token],
  );
  return rows[0] ?? null;
}

/** How many comments the client can see on each of a project's tasks. */
export async function countClientComments(projectId: number): Promise<Map<number, number>> {
  const [rows] = await db().execute<Row<{ task_id: number; n: number }>[]>(
    'SELECT m.task_id, COUNT(*) AS n FROM task_comments m JOIN tasks t ON t.id = m.task_id WHERE t.project_id = ? AND m.for_client = 1 GROUP BY m.task_id',
    [projectId],
  );
  return new Map(rows.map(row => [row.task_id, Number(row.n)]));
}

// --- Columns -------------------------------------------------------------------------------------

/** Gives a project its default columns if it has none, and places any tasks that have no column. */
export async function ensureColumns(projectId: number): Promise<void> {
  const [existing] = await db().execute<Row<{ n: number }>[]>('SELECT COUNT(*) AS n FROM task_columns WHERE project_id = ?', [projectId]);
  if (!Number(existing[0]?.n)) {
    await db().execute(
      `INSERT INTO task_columns (project_id, name, sort_order, is_done, legacy_status)
       VALUES (?, 'To do', 1, 0, 'todo'), (?, 'In progress', 2, 0, 'doing'), (?, 'Done', 3, 1, 'done')`,
      [projectId, projectId, projectId],
    );
  }
  await db().execute(
    `UPDATE tasks t JOIN task_columns c ON c.project_id = t.project_id AND c.legacy_status = t.status
     SET t.column_id = c.id WHERE t.project_id = ? AND t.column_id IS NULL`,
    [projectId],
  );
}

export async function listTaskColumns(projectId: number): Promise<TaskColumn[]> {
  const [rows] = await db().execute<Row<TaskColumn>[]>(
    'SELECT id, project_id, name, is_done, legacy_status FROM task_columns WHERE project_id = ? ORDER BY sort_order, id',
    [projectId],
  );
  return rows;
}

async function getColumn(id: number, connection?: PoolConnection): Promise<TaskColumn | null> {
  const [rows] = await (connection ?? db()).execute<Row<TaskColumn>[]>('SELECT id, project_id, name, is_done, legacy_status FROM task_columns WHERE id = ?', [id]);
  return rows[0] ?? null;
}

const statusFor = (column: TaskColumn): LegacyStatus => column.legacy_status ?? (column.is_done ? 'done' : 'todo');

export async function createTaskColumn(projectId: number, name: string): Promise<TaskColumn> {
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO task_columns (project_id, name, sort_order) SELECT ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM task_columns WHERE project_id = ?',
    [projectId, name, projectId],
  );
  return { id: result.insertId, project_id: projectId, name, is_done: 0, legacy_status: null };
}

export async function updateTaskColumn(id: number, fields: { name?: string; isDone?: boolean }): Promise<void> {
  if (fields.name !== undefined) await db().execute('UPDATE task_columns SET name = ? WHERE id = ?', [fields.name, id]);
  if (fields.isDone !== undefined) await db().execute('UPDATE task_columns SET is_done = ? WHERE id = ?', [fields.isDone ? 1 : 0, id]);
}

/** Saves a new left-to-right order for a project's columns (ids from other projects are ignored). */
export async function reorderTaskColumns(projectId: number, ids: number[]): Promise<void> {
  for (const [index, id] of ids.entries()) await db().execute('UPDATE task_columns SET sort_order = ? WHERE id = ? AND project_id = ?', [index + 1, id, projectId]);
}

/** Deletes a column; its cards move to the end of the project's first remaining column. False if it is the last column. */
export async function deleteTaskColumn(id: number): Promise<boolean> {
  const column = await getColumn(id);
  if (!column) return true;
  const [others] = await db().execute<Row<{ id: number }>[]>('SELECT id FROM task_columns WHERE project_id = ? AND id <> ? ORDER BY sort_order, id', [column.project_id, id]);
  const target = others[0] ? await getColumn(others[0].id) : null;
  if (!target) return false;
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [last] = await connection.execute<Row<{ top: number | null }>[]>('SELECT MAX(position) AS top FROM tasks WHERE column_id = ?', [target.id]);
    const [moving] = await connection.execute<Row<{ id: number }>[]>('SELECT id FROM tasks WHERE column_id = ? ORDER BY position, id', [id]);
    let position = Number(last[0]?.top ?? -1);
    for (const task of moving) {
      position += 1;
      await connection.execute('UPDATE tasks SET column_id = ?, status = ?, position = ? WHERE id = ?', [target.id, statusFor(target), position, task.id]);
    }
    await connection.execute('DELETE FROM task_columns WHERE id = ?', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return true;
}

// --- Tasks ---------------------------------------------------------------------------------------

export async function listTasks(projectId: number): Promise<Task[]> {
  const [rows] = await db().execute<Row<Task>[]>(
    `SELECT t.id, t.project_id, t.column_id, t.parent_id, t.title, t.notes, t.position, t.assignee, DATE_FORMAT(t.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due_date,
       t.created_by, t.created_at, t.email_id, t.minutes, t.minutes_estimated,
       (SELECT COUNT(*) FROM task_comments m WHERE m.task_id = t.id) AS comment_count,
       (SELECT COUNT(*) FROM task_attachments a WHERE a.task_id = t.id) AS attachment_count
     FROM tasks t WHERE t.project_id = ? AND t.column_id IS NOT NULL ORDER BY t.position, t.id`,
    [projectId],
  );
  return rows.map(row => ({ ...row, comment_count: Number(row.comment_count), attachment_count: Number(row.attachment_count) }));
}

export type OpenTask = { id: number; project_id: number; parent_title: string | null; title: string; notes: string | null; column_name: string; assignee: string | null; due_date: string | null; created_at: string; started: boolean; idle_days: number };

/** Every unfinished task on every board, soonest due first (the AI manager's view of the work). */
export async function listOpenTasks(limit = 300): Promise<OpenTask[]> {
  const [rows] = await db().query<Row<OpenTask>[]>(
    `SELECT t.id, t.project_id, (SELECT o.title FROM tasks o WHERE o.id = t.parent_id) AS parent_title, t.title, LEFT(t.notes, 240) AS notes, c.name AS column_name, t.assignee,
       DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due_date, DATE_FORMAT(t.created_at, '%Y-%m-%d') AS created_at,
       c.sort_order > (SELECT MIN(f.sort_order) FROM task_columns f WHERE f.project_id = t.project_id) AS started,
       DATEDIFF(CURRENT_TIMESTAMP, t.updated_at) AS idle_days
     FROM tasks t JOIN task_columns c ON c.id = t.column_id
     WHERE c.is_done = 0 ORDER BY t.due_date IS NULL, t.due_date, t.id LIMIT ?`,
    [limit],
  );
  return rows.map(row => ({ ...row, started: Boolean(Number(row.started)), idle_days: Number(row.idle_days) }));
}

export type Workload = { project_id: number; assignee: string; tasks: number };

/** How many tasks each person has had on each project, finished ones included: who usually works on what. */
export async function listWorkload(): Promise<Workload[]> {
  const [rows] = await db().query<Row<Workload>[]>(
    'SELECT project_id, assignee, COUNT(*) AS tasks FROM tasks WHERE assignee IS NOT NULL GROUP BY project_id, assignee ORDER BY project_id, tasks DESC, assignee',
  );
  return rows.map(row => ({ ...row, tasks: Number(row.tasks) }));
}

export async function getTaskProjectId(taskId: number): Promise<number | null> {
  const [rows] = await db().execute<Row<{ project_id: number }>[]>('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
  return rows[0]?.project_id ?? null;
}

/** True for a card on the board, false for a child task (clients aren't shown those). */
export async function isCard(taskId: number): Promise<boolean> {
  const [rows] = await db().execute<RowDataPacket[]>('SELECT 1 FROM tasks WHERE id = ? AND parent_id IS NULL', [taskId]);
  return rows.length > 0;
}

export async function createTask(input: { columnId: number; parentId?: number | null; title: string; notes: string | null; assignee: string | null; dueDate: string | null; createdBy: string; emailId?: number }): Promise<number | null> {
  const column = await getColumn(input.columnId);
  if (!column) return null;
  if (input.parentId && (!(await isCard(input.parentId)) || (await getTaskProjectId(input.parentId)) !== column.project_id)) return null;
  // New cards go to the top of their column.
  await db().execute('UPDATE tasks SET position = position + 1 WHERE column_id = ?', [column.id]);
  const [result] = await db().execute<ResultSetHeader>(
    `INSERT INTO tasks (project_id, column_id, title, notes, status, position, assignee, due_date, created_by, parent_id, email_id, completed_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ${column.is_done ? 'CURRENT_TIMESTAMP' : 'NULL'})`,
    [column.project_id, column.id, input.title, input.notes, statusFor(column), input.assignee, input.dueDate, input.createdBy, input.parentId ?? null, input.emailId ?? null],
  );
  return result.insertId;
}

/**
 * Changes what's given and leaves the rest. A start date is never left after the due date: whichever way that
 * would happen, the task starts on its due date instead. False if the task is gone.
 */
export async function updateTask(id: number, fields: { title?: string; notes?: string | null; assignee?: string | null; startDate?: string | null; dueDate?: string | null; minutes?: number | null }): Promise<boolean> {
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if (fields.title !== undefined) { sets.push('title = ?'); values.push(fields.title); }
  if (fields.notes !== undefined) { sets.push('notes = ?'); values.push(fields.notes); }
  if (fields.assignee !== undefined) { sets.push('assignee = ?'); values.push(fields.assignee); }
  if (fields.dueDate !== undefined) { sets.push('due_date = ?'); values.push(fields.dueDate); }
  // MySQL sets columns in order, so due_date is already the new one here.
  if (fields.startDate !== undefined) { sets.push('start_date = IF(due_date < ?, due_date, ?)'); values.push(fields.startDate, fields.startDate); }
  else if (fields.dueDate) sets.push('start_date = IF(due_date < start_date, due_date, start_date)');
  // Someone typing the time has checked it, so it's no longer an estimate.
  if (fields.minutes !== undefined) { sets.push('minutes = ?', 'minutes_estimated = 0'); values.push(fields.minutes); }
  if (!sets.length) return true;
  const [result] = await db().execute<ResultSetHeader>(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  return result.affectedRows > 0;
}

/** Deletes a task (its child tasks and comments cascade). Its files and notes go to the drive's bin first. */
export async function deleteTask(id: number, by: string): Promise<void> {
  await inTransaction(async connection => {
    await binTask(connection, id, by);
    await connection.execute('DELETE FROM tasks WHERE id = ?', [id]);
  });
}

/** Moves a card to `columnId` at `index` (0 = top) and renumbers that column. */
export async function moveTask(id: number, columnId: number, index: number): Promise<void> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [found] = await connection.execute<Row<{ project_id: number }>[]>('SELECT project_id FROM tasks WHERE id = ? FOR UPDATE', [id]);
    const column = await getColumn(columnId, connection);
    if (!found[0] || !column || column.project_id !== found[0].project_id) { await connection.rollback(); return; }
    const [others] = await connection.execute<Row<{ id: number }>[]>(
      'SELECT id FROM tasks WHERE column_id = ? AND id <> ? ORDER BY position, id FOR UPDATE',
      [column.id, id],
    );
    const order = others.map(row => row.id);
    order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
    await connection.execute(
      `UPDATE tasks SET column_id = ?, status = ?, completed_at = ${column.is_done ? 'COALESCE(completed_at, CURRENT_TIMESTAMP)' : 'NULL'} WHERE id = ?`,
      [column.id, statusFor(column), id],
    );
    for (const [position, taskId] of order.entries()) await connection.execute('UPDATE tasks SET position = ? WHERE id = ?', [position, taskId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Moves a task to the top of another project: its first open column, or its done one if the task is finished.
 * Its child tasks go with it; a child moved by itself becomes a card of its own.
 */
export async function moveTaskToProject(id: number, projectId: number): Promise<boolean> {
  await ensureColumns(projectId);
  const [rows] = await db().execute<Row<{ project_id: number; is_done: number | null }>[]>(
    'SELECT t.project_id, c.is_done FROM tasks t LEFT JOIN task_columns c ON c.id = t.column_id WHERE t.id = ?',
    [id],
  );
  const columns = await listTaskColumns(projectId);
  const columnFor = (isDone: unknown) => columns.find(item => Boolean(item.is_done) === Boolean(isDone)) ?? columns[0];
  const column = columnFor(rows[0]?.is_done);
  if (!rows[0] || !column) return false;
  if (rows[0].project_id === projectId) return true;
  const [children] = await db().execute<Row<{ id: number; is_done: number | null }>[]>('SELECT t.id, c.is_done FROM tasks t LEFT JOIN task_columns c ON c.id = t.column_id WHERE t.parent_id = ?', [id]);
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('UPDATE tasks SET position = position + 1 WHERE column_id = ?', [column.id]);
    await connection.execute('UPDATE tasks SET project_id = ?, column_id = ?, status = ?, position = 0, parent_id = NULL WHERE id = ?', [projectId, column.id, statusFor(column), id]);
    for (const child of children) {
      const target = columnFor(child.is_done);
      await connection.execute('UPDATE tasks SET project_id = ?, column_id = ?, status = ? WHERE id = ?', [projectId, target.id, statusFor(target), child.id]);
    }
    // (An imported task keeps its import_key, so sending it again says it has moved rather than adding it twice.)
    // Its notes in the drive go too (its attachments follow by themselves).
    await connection.execute('UPDATE drive_notes n JOIN tasks t ON t.id = n.task_id SET n.project_id = t.project_id WHERE ? IN (t.id, t.parent_id)', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return true;
}

// --- Comments and attachments ----------------------------------------------------------------------

export async function listTaskComments(taskId: number): Promise<TaskComment[]> {
  const [rows] = await db().execute<Row<TaskComment>[]>('SELECT id, task_id, author, body, for_client, created_at FROM task_comments WHERE task_id = ? ORDER BY created_at, id', [taskId]);
  return rows;
}

export async function addTaskComment(taskId: number, author: string, body: string, forClient = false): Promise<TaskComment> {
  const [result] = await db().execute<ResultSetHeader>('INSERT INTO task_comments (task_id, author, body, for_client) VALUES (?, ?, ?, ?)', [taskId, author, body, forClient ? 1 : 0]);
  return { id: result.insertId, task_id: taskId, author, body, for_client: forClient ? 1 : 0, created_at: new Date().toISOString() };
}

export async function deleteTaskComment(id: number): Promise<void> {
  await db().execute('DELETE FROM task_comments WHERE id = ?', [id]);
}

export async function listTaskAttachments(taskId: number): Promise<TaskAttachment[]> {
  const [rows] = await db().execute<Row<TaskAttachment>[]>(
    'SELECT id, task_id, name, mime, size, uploaded_by, created_at FROM task_attachments WHERE task_id = ? ORDER BY created_at, id',
    [taskId],
  );
  return rows;
}

export async function addTaskAttachment(input: { taskId: number; name: string; objectKey: string; mime: string; size: number; sha256: string; uploadedBy: string }): Promise<TaskAttachment> {
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO task_attachments (task_id, name, object_key, mime, size, sha256, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [input.taskId, input.name, input.objectKey, input.mime, input.size, input.sha256, input.uploadedBy],
  );
  return { id: result.insertId, task_id: input.taskId, name: input.name, mime: input.mime, size: input.size, uploaded_by: input.uploadedBy, created_at: new Date().toISOString() };
}

export async function getTaskAttachment(id: number): Promise<(TaskAttachment & { object_key: string }) | null> {
  const [rows] = await db().execute<Row<TaskAttachment & { object_key: string }>[]>(
    'SELECT id, task_id, name, object_key, mime, size, uploaded_by, created_at FROM task_attachments WHERE id = ?',
    [id],
  );
  return rows[0] ?? null;
}

/** Moves an attachment to the drive's bin, where it stays for 30 days. */
export async function deleteTaskAttachment(id: number, by: string): Promise<void> {
  await binAttachment(id, by);
}
