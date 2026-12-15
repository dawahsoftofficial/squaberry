import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { db } from './db';

// Task manager SQL: projects and the cards on their boards. Cards are ordered by `position` within
// each status column; moving a card renumbers its new column.

type Row<T> = T & RowDataPacket;

export const taskStatuses = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export const isTaskStatus = (value: unknown): value is TaskStatus => taskStatuses.includes(value as TaskStatus);

export type TaskProject = { id: number; name: string; colour: string; open_tasks: number };
export type Task = {
  id: number;
  project_id: number;
  title: string;
  notes: string | null;
  status: TaskStatus;
  position: number;
  assignee: string | null;
  due_date: string | null;
  created_by: string;
  created_at: string;
};

export async function listTaskProjects(): Promise<TaskProject[]> {
  const [rows] = await db().query<Row<TaskProject>[]>(
    `SELECT p.id, p.name, p.colour, (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'done') AS open_tasks
     FROM task_projects p ORDER BY p.sort_order, p.id`,
  );
  return rows.map(row => ({ ...row, open_tasks: Number(row.open_tasks) }));
}

export async function createTaskProject(name: string, colour: string): Promise<number> {
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO task_projects (name, colour, sort_order) SELECT ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM task_projects',
    [name, colour],
  );
  return result.insertId;
}

export async function renameTaskProject(id: number, name: string, colour: string): Promise<void> {
  await db().execute('UPDATE task_projects SET name = ?, colour = ? WHERE id = ?', [name, colour, id]);
}

export async function deleteTaskProject(id: number): Promise<void> {
  await db().execute('DELETE FROM task_projects WHERE id = ?', [id]); // its tasks cascade
}

export async function listTasks(projectId: number): Promise<Task[]> {
  const [rows] = await db().execute<Row<Task>[]>(
    `SELECT id, project_id, title, notes, status, position, assignee, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, created_by, created_at
     FROM tasks WHERE project_id = ? ORDER BY FIELD(status, 'todo', 'doing', 'done'), position, id`,
    [projectId],
  );
  return rows;
}

export async function createTask(input: { projectId: number; title: string; status: TaskStatus; assignee: string | null; dueDate: string | null; createdBy: string }): Promise<number> {
  // New cards go to the top of their column.
  await db().execute('UPDATE tasks SET position = position + 1 WHERE project_id = ? AND status = ?', [input.projectId, input.status]);
  const [result] = await db().execute<ResultSetHeader>(
    `INSERT INTO tasks (project_id, title, status, position, assignee, due_date, created_by, completed_at)
     VALUES (?, ?, ?, 0, ?, ?, ?, ${input.status === 'done' ? 'CURRENT_TIMESTAMP' : 'NULL'})`,
    [input.projectId, input.title, input.status, input.assignee, input.dueDate, input.createdBy],
  );
  return result.insertId;
}

export async function updateTask(id: number, fields: { title: string; notes: string | null; assignee: string | null; dueDate: string | null }): Promise<void> {
  await db().execute('UPDATE tasks SET title = ?, notes = ?, assignee = ?, due_date = ? WHERE id = ?', [fields.title, fields.notes, fields.assignee, fields.dueDate, id]);
}

export async function deleteTask(id: number): Promise<void> {
  await db().execute('DELETE FROM tasks WHERE id = ?', [id]);
}

/** Moves a card to `status` at `index` (0 = top) and renumbers that column. */
export async function moveTask(id: number, status: TaskStatus, index: number): Promise<void> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [found] = await connection.execute<Row<{ project_id: number; status: TaskStatus }>[]>('SELECT project_id, status FROM tasks WHERE id = ? FOR UPDATE', [id]);
    const task = found[0];
    if (!task) { await connection.rollback(); return; }
    const [column] = await connection.execute<Row<{ id: number }>[]>(
      'SELECT id FROM tasks WHERE project_id = ? AND status = ? AND id <> ? ORDER BY position, id FOR UPDATE',
      [task.project_id, status, id],
    );
    const order = column.map(row => row.id);
    order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
    await connection.execute(
      `UPDATE tasks SET status = ?, completed_at = CASE WHEN ? = 'done' THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE NULL END WHERE id = ?`,
      [status, status, id],
    );
    for (const [position, taskId] of order.entries()) {
      await connection.execute('UPDATE tasks SET position = ? WHERE id = ?', [position, taskId]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
