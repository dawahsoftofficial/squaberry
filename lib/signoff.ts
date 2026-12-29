import 'server-only';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from './db';
import { addTaskComment } from './tasks';
import { londonDay } from './visits';

// End-of-day sign-off reports. The facts always come from the board; the person adds a reason for each
// task that was due and isn't finished, and Claude writes the summary (writeSignoff in lib/task-ai.ts),
// which they can change before signing off.

type Row<T> = T & RowDataPacket;
export type SignoffScope = 'mine' | 'team';
export type SignoffTask = { id: number; projectId: number; title: string; project: string; assignee: string; due: string; column: string; reason: string };
export type SignoffFacts = { day: string; author: string; scope: SignoffScope; done: SignoffTask[]; doing: SignoffTask[]; due: SignoffTask[]; waiting: number; note: string };
export type Signoff = { id: number; day: string; author: string; scope: SignoffScope; summary: string; facts: SignoffFacts; createdAt: string };
export type SignoffAnswers = { reasons: Record<string, string>; note: string };

/** Today's work for one person, or for everyone: finished today, in progress, and due but not finished. */
export async function signoffFacts(author: string, scope: SignoffScope, answers: SignoffAnswers = { reasons: {}, note: '' }): Promise<SignoffFacts> {
  const day = londonDay();
  const [rows] = await db().execute<Row<{ id: number; project_id: number; title: string; project: string; assignee: string | null; due: string | null; column_name: string; is_done: number; started: number; completed_at: Date | null }>[]>(
    `SELECT t.id, t.project_id, t.title, p.name AS project, t.assignee, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due, c.name AS column_name, c.is_done, t.completed_at,
       c.sort_order > (SELECT MIN(f.sort_order) FROM task_columns f WHERE f.project_id = t.project_id) AS started
     FROM tasks t JOIN task_columns c ON c.id = t.column_id JOIN task_projects p ON p.id = t.project_id
     WHERE (c.is_done = 0 OR t.completed_at > UTC_TIMESTAMP() - INTERVAL 2 DAY)${scope === 'mine' ? ' AND t.assignee = ?' : ''}
     ORDER BY t.due_date IS NULL, t.due_date, t.id LIMIT 1000`,
    scope === 'mine' ? [author] : [],
  );
  const facts: SignoffFacts = { day, author, scope, done: [], doing: [], due: [], waiting: 0, note: answers.note };
  for (const row of rows) {
    const task: SignoffTask = { id: row.id, projectId: row.project_id, title: row.title, project: row.project, assignee: row.assignee ?? '', due: row.due ?? '', column: row.column_name, reason: '' };
    if (row.is_done) {
      if (row.completed_at && londonDay(row.completed_at) === day) facts.done.push(task);
      continue;
    }
    if (Number(row.started)) facts.doing.push(task);
    else facts.waiting += 1;
    if (row.due && row.due <= day) facts.due.push({ ...task, reason: answers.reasons[row.id] ?? '' });
  }
  return facts;
}

const fromRow = (row: { id: number; day: string; author: string; scope: SignoffScope; summary: string; facts: string; created_at: Date }): Signoff => ({
  id: row.id, day: row.day, author: row.author, scope: row.scope, summary: row.summary, facts: JSON.parse(row.facts) as SignoffFacts, createdAt: row.created_at.toISOString(),
});
const columns = "id, DATE_FORMAT(day, '%Y-%m-%d') AS day, author, scope, summary, facts, created_at";
type SignoffRow = Row<Parameters<typeof fromRow>[0]>;

/** Saved reports, newest first: everyone's, or only `author`'s own. */
export async function listSignoffs(author: string | null, limit: number): Promise<Signoff[]> {
  const [rows] = await db().query<SignoffRow[]>(
    `SELECT ${columns} FROM task_signoffs ${author === null ? '' : 'WHERE author = ? '}ORDER BY day DESC, created_at DESC LIMIT ?`,
    author === null ? [limit] : [author, limit],
  );
  return rows.map(fromRow);
}

export async function getSignoff(day: string, author: string, scope: SignoffScope): Promise<Signoff | null> {
  const [rows] = await db().execute<SignoffRow[]>(`SELECT ${columns} FROM task_signoffs WHERE day = ? AND author = ? AND scope = ?`, [day, author, scope]);
  return rows[0] ? fromRow(rows[0]) : null;
}

/** Saves the report, and puts each new reason on its task as a comment (the team only, never the client). */
export async function saveSignoff(facts: SignoffFacts, summary: string): Promise<void> {
  const before = await getSignoff(facts.day, facts.author, facts.scope);
  await db().execute(
    `INSERT INTO task_signoffs (day, author, scope, summary, facts) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE summary = VALUES(summary), facts = VALUES(facts), created_at = CURRENT_TIMESTAMP`,
    [facts.day, facts.author, facts.scope, summary, JSON.stringify(facts)],
  );
  const date = new Date(`${facts.day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  for (const task of facts.due) {
    if (!task.reason || before?.facts.due.some(old => old.id === task.id && old.reason === task.reason)) continue;
    await addTaskComment(task.id, facts.author, `Not finished on ${date}: ${task.reason}`);
  }
}
