import 'server-only';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { londonToUtc } from '@/app/admin/(panel)/money';
import { listTeamUsers } from './data';
import { db } from './db';
import { looksLikeToken, newLinkToken } from './task-links';
import { isDay, MAX_HOURS } from './task-meta';
import { ensureColumns, type LegacyStatus, type TaskColumn } from './tasks';
import { londonDay } from './visits';

// Import links, /api/v1/task-import/<token>: one for each project, for an AI (or a script) to put a list of
// tasks on that project's board, with the hours each took. Opening the link gives the instructions
// (lib/task-import-guide.ts); posting to it adds or updates. Whoever has the link can only touch the tasks
// that came through it: it never deletes, and never shows anything else on the board. It's described for
// people in lib/openapi.ts.

type Row<T> = T & RowDataPacket;
type Fields = Record<string, unknown>;
export type ImportProject = { id: number; name: string };
export type ImportProblem = { task: string; field: string; message: string };
export type ImportResult = { added: number; updated: number; problems: ImportProblem[] };
export type ImportLink = { token: string; usedAt: string | null };
export type ImportListItem = { id: number; name: string; link: ImportLink | null; imported: number };

export const MAX_IMPORT = 200;
export const IMPORTER = 'Task import';

// --- The links ---------------------------------------------------------------------------------------

const linkOf = (row: { import_token: string | null; import_used_at: Date | null }): ImportLink | null =>
  row.import_token ? { token: row.import_token, usedAt: row.import_used_at ? new Date(row.import_used_at).toISOString() : null } : null;

export async function getImportLink(projectId: number): Promise<ImportLink | null> {
  const [rows] = await db().execute<Row<{ import_token: string | null; import_used_at: Date | null }>[]>('SELECT import_token, import_used_at FROM task_projects WHERE id = ? AND is_inbox = 0', [projectId]);
  return rows[0] ? linkOf(rows[0]) : null;
}

/** Makes the project's link, or with `on` false switches it off. Making it again replaces the old one. */
export async function setImportLink(projectId: number, on: boolean): Promise<ImportLink | null> {
  await db().execute('UPDATE task_projects SET import_token = ?, import_used_at = NULL WHERE id = ? AND is_inbox = 0', [on ? newLinkToken() : null, projectId]);
  return getImportLink(projectId);
}

/** Every project with its link, for the API pages. */
export async function listImportLinks(): Promise<ImportListItem[]> {
  const [rows] = await db().query<Row<{ id: number; name: string; import_token: string | null; import_used_at: Date | null; imported: number }>[]>(
    `SELECT p.id, p.name, p.import_token, p.import_used_at, (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.import_key IS NOT NULL) AS imported
     FROM task_projects p WHERE p.is_inbox = 0 ORDER BY p.sort_order, p.id`,
  );
  return rows.map(row => ({ id: row.id, name: row.name, link: linkOf(row), imported: Number(row.imported) }));
}

export async function projectForImport(token: string): Promise<ImportProject | null> {
  if (!looksLikeToken(token)) return null;
  const [rows] = await db().execute<Row<ImportProject>[]>('SELECT id, name FROM task_projects WHERE import_token = ? AND is_inbox = 0', [token]);
  return rows[0] ? { id: rows[0].id, name: rows[0].name } : null;
}

/** What has already come through the link, so a second thread can carry on without adding things twice. */
export async function importedTasks(projectId: number, limit = 300): Promise<{ id: string; title: string }[]> {
  const [rows] = await db().query<Row<{ import_key: string; title: string }>[]>('SELECT import_key, title FROM tasks WHERE project_id = ? AND import_key LIKE ? ORDER BY id DESC LIMIT ?', [projectId, `${projectId}:%`, limit]);
  return rows.map(row => ({ id: row.import_key.slice(row.import_key.indexOf(':') + 1), title: row.title }));
}

// --- Reading what was sent -----------------------------------------------------------------------------

export const importStatuses = ['done', 'in_progress', 'todo'] as const;
type Status = (typeof importStatuses)[number];

/** A field that wasn't sent is undefined; null clears it. */
type Incoming = {
  id: string; title?: string; notes?: string | null; status?: Status; minutes?: number | null; estimated?: boolean;
  started?: string | null; completed?: string; due?: string | null; person?: string | null;
};

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

function readTask(source: unknown, position: number, today: string, problems: ImportProblem[]): Incoming | null {
  const given = isObject(source) ? String(source.id ?? '').trim() : '';
  const label = given.slice(0, 100) || `number ${position + 1}`;
  const before = problems.length;
  const wrong = (field: string, message: string) => { problems.push({ task: label, field, message }); };
  if (!isObject(source)) { wrong('', 'must be an object'); return null; }
  if (!/^[\x20-\x7e]{1,100}$/.test(given)) wrong('id', 'is needed: your own id for the task, 1 to 100 plain characters, such as "checkout-redesign"');

  const task: Incoming = { id: given };
  if (source.title !== undefined) {
    const title = typeof source.title === 'string' ? source.title.replace(/\s+/g, ' ').trim() : '';
    if (!title || title.length > 200) wrong('title', 'must be text, up to 200 characters');
    else task.title = title;
  }
  if (source.description !== undefined) {
    if (source.description === null) task.notes = null;
    else if (typeof source.description !== 'string' || source.description.length > 4000) wrong('description', 'must be text, up to 4,000 characters');
    else task.notes = source.description.replace(/\r\n/g, '\n').trim() || null;
  }
  if (source.status !== undefined) {
    if (importStatuses.includes(source.status as Status)) task.status = source.status as Status;
    else wrong('status', `must be one of ${importStatuses.join(', ')}`);
  }
  if (source.hours !== undefined) {
    if (source.hours === null) task.minutes = null;
    else if (typeof source.hours !== 'number' || !(source.hours >= 0 && source.hours <= MAX_HOURS)) wrong('hours', `must be a number from 0 to ${MAX_HOURS}, such as 2.5 for two and a half hours`);
    else task.minutes = Math.round(source.hours * 60);
  }
  if (source.hours_estimated !== undefined) {
    if (typeof source.hours_estimated === 'boolean') task.estimated = source.hours_estimated;
    else wrong('hours_estimated', 'must be true or false');
  }
  const day = (field: string): string | null | undefined => {
    const value = source[field];
    if (value === undefined || value === null) return value;
    const read = typeof value === 'string' ? value.trim().slice(0, 10) : '';
    if (isDay(read)) return read;
    wrong(field, 'must be a date such as 2026-12-30');
    return undefined;
  };
  task.started = day('started_on');
  task.due = day('due_on');
  const completed = day('completed_on');
  if (completed && completed > today) wrong('completed_on', 'is in the future');
  else if (completed && task.status && task.status !== 'done') wrong('completed_on', 'only goes with the status "done"');
  else if (completed) task.completed = completed;
  if (source.person !== undefined) {
    if (source.person === null) task.person = null;
    else if (typeof source.person !== 'string') wrong('person', 'must be a name');
    else task.person = source.person.replace(/\s+/g, ' ').trim() || null;
  }
  return problems.length === before ? task : null;
}

/** The team member meant by a name: their full name, or a first name only one person has. */
function memberCalled(name: string, team: string[]): string | null {
  const wanted = name.toLowerCase();
  const exact = team.find(member => member.toLowerCase() === wanted);
  if (exact) return exact;
  const first = team.filter(member => member.toLowerCase().split(' ')[0] === wanted.split(' ')[0] && !wanted.includes(' '));
  return first.length === 1 ? first[0] : null;
}

// --- Saving --------------------------------------------------------------------------------------------

/** Midday in London on that day, so it's the same day for everyone reading it. */
const middayOn = (day: string) => londonToUtc(day, '12:00');

/** Checks and saves a list. Tasks with a mistake are left out and listed; the rest are saved together. */
export async function importTasks(project: ImportProject, list: unknown[]): Promise<ImportResult> {
  const problems: ImportProblem[] = [];
  const today = londonDay();
  const wanted = new Map<string, Incoming>();
  for (const [index, item] of list.entries()) {
    const task = readTask(item, index, today, problems);
    if (!task) continue;
    if (wanted.has(task.id)) problems.push({ task: task.id, field: 'id', message: 'is in this list twice, so only the first was used' });
    else wanted.set(task.id, task);
  }
  const result: ImportResult = { added: 0, updated: 0, problems };
  if (!wanted.size) return result;

  const team = ['Admin', ...(await listTeamUsers()).filter(user => user.active).map(user => user.name)];
  await ensureColumns(project.id);
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    // Two lists sent at once wait for each other here, so neither adds what the other just did.
    await connection.execute('SELECT id FROM task_projects WHERE id = ? FOR UPDATE', [project.id]);
    await saveAll(connection, project, [...wanted.values()], team, result);
    await connection.execute('UPDATE task_projects SET import_used_at = UTC_TIMESTAMP() WHERE id = ?', [project.id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return result;
}

async function saveAll(connection: PoolConnection, project: ImportProject, tasks: Incoming[], team: string[], result: ImportResult): Promise<void> {
  const [columns] = await connection.execute<Row<TaskColumn>[]>('SELECT id, project_id, name, is_done, legacy_status FROM task_columns WHERE project_id = ? ORDER BY sort_order, id', [project.id]);
  const open = columns.filter(column => !column.is_done);
  const columnFor: Record<Status, TaskColumn | undefined> = {
    done: columns.find(column => column.is_done),
    todo: open[0],
    in_progress: open.find(column => column.legacy_status === 'doing') ?? open[1] ?? open[0],
  };
  const statusOf = (columnId: number | null): Status => {
    const column = columns.find(item => item.id === columnId);
    return column?.is_done ? 'done' : !column || column.id === open[0]?.id ? 'todo' : 'in_progress';
  };
  const legacy = (column: TaskColumn): LegacyStatus => column.legacy_status ?? (column.is_done ? 'done' : 'todo');

  const keyOf = (task: Incoming) => `${project.id}:${task.id}`;
  const [rows] = await connection.query<Row<{ id: number; project_id: number; column_id: number | null; import_key: string }>[]>('SELECT id, project_id, column_id, import_key FROM tasks WHERE import_key IN (?) FOR UPDATE', [tasks.map(keyOf)]);
  const existing = new Map(rows.map(row => [row.import_key, row]));
  const report = (task: Incoming, field: string, message: string) => { result.problems.push({ task: task.id, field, message }); };
  const added = new Map<number, number>();

  for (const task of tasks) {
    const found = existing.get(keyOf(task));
    if (found && found.project_id !== project.id) { report(task, 'id', 'has been moved to another project, so it was left alone'); continue; }
    if (!found && !task.title) { report(task, 'title', 'is needed the first time a task is sent'); continue; }
    const now = found ? statusOf(found.column_id) : null;
    const status = task.status ?? now ?? 'done';
    const column = columnFor[status];
    if (!column) { report(task, 'status', `can’t be "${status}": this board has no column for it`); continue; }
    if (task.completed && status !== 'done') { report(task, 'completed_on', 'only goes with the status "done"'); continue; }

    const values: Fields = {};
    if (task.title !== undefined) values.title = task.title;
    if (task.notes !== undefined) values.notes = task.notes;
    if (task.minutes !== undefined) { values.minutes = task.minutes; values.minutes_estimated = task.minutes !== null && task.estimated ? 1 : 0; }
    else if (task.estimated !== undefined) values.minutes_estimated = task.estimated ? 1 : 0;
    if (task.started !== undefined) values.start_date = task.started;
    if (task.due !== undefined) values.due_date = task.due;
    if (task.person !== undefined) {
      const member = task.person && memberCalled(task.person, team);
      if (task.person && !member) report(task, 'person', `“${task.person.slice(0, 60)}” isn’t someone on the team, so the task was saved without a person`);
      else values.assignee = member || null;
    }
    if (!found || now !== status) {
      values.column_id = column.id;
      values.status = legacy(column);
      values.completed_at = status === 'done' ? (task.completed ? middayOn(task.completed) : new Date()) : null;
      // New and moved cards go to the top, in the order they were sent.
      const place = added.get(column.id) ?? 0;
      await connection.execute('UPDATE tasks SET position = position + 1 WHERE column_id = ? AND position >= ?', [column.id, place]);
      values.position = place;
      added.set(column.id, place + 1);
    } else if (task.completed) values.completed_at = middayOn(task.completed);

    let id = found?.id;
    if (id) {
      if (Object.keys(values).length) await connection.query('UPDATE tasks SET ? WHERE id = ?', [values, id]);
      result.updated += 1;
    } else {
      const [insert] = await connection.query<ResultSetHeader>('INSERT INTO tasks SET ?', [{ ...values, project_id: project.id, created_by: IMPORTER, import_key: keyOf(task) }]);
      id = insert.insertId;
      result.added += 1;
    }
    // A start is never left after the due date (the same rule as updateTask()).
    await connection.execute('UPDATE tasks SET start_date = due_date WHERE id = ? AND start_date > due_date', [id]);
  }
}
