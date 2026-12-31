import 'server-only';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from './db';
import { londonDay } from './visits';

// Every board at once: the timeline (/admin/tasks/timeline, which saves through updateTaskAction()), the team's progress
// (/admin/tasks/team, for the site admin and Administrators) and the short version of it on the wall of the
// admin's room in the Squaberry Office.

type Row<T> = T & RowDataPacket;
/** Days are London days, "2026-12-29", or '' for none. `start` is only set when someone
 *  has planned it; without one a task starts on the day it was `added`. `under` is the card a child task sits under. */
export type PlanTask = { id: number; projectId: number; project: string; colour: string; title: string; under: string; assignee: string; column: string; started: boolean; done: boolean; added: string; start: string; due: string; finished: string };

/** Unfinished tasks, and those finished in the last `days` days, soonest due first. */
export async function listPlan(days = 14): Promise<PlanTask[]> {
  const [rows] = await db().query<Row<{ id: number; project_id: number; project: string; colour: string; title: string; under: string | null; assignee: string | null; column_name: string; started: number; is_done: number; created_at: Date; start: string | null; due: string | null; completed_at: Date | null }>[]>(
    `SELECT t.id, t.project_id, p.name AS project, p.colour, t.title, o.title AS under, t.assignee, c.name AS column_name, c.is_done, t.created_at, t.completed_at,
       DATE_FORMAT(t.start_date, '%Y-%m-%d') AS start, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due, c.sort_order > (SELECT MIN(f.sort_order) FROM task_columns f WHERE f.project_id = t.project_id) AS started
     FROM tasks t JOIN task_columns c ON c.id = t.column_id JOIN task_projects p ON p.id = t.project_id LEFT JOIN tasks o ON o.id = t.parent_id
     WHERE c.is_done = 0 OR t.completed_at > UTC_TIMESTAMP() - INTERVAL ? DAY
     ORDER BY c.is_done, t.due_date IS NULL, t.due_date, t.created_at, t.id LIMIT 2000`,
    [days],
  );
  return rows.map(row => ({
    id: row.id, projectId: row.project_id, project: row.project, colour: row.colour, title: row.title, under: row.under ?? '', assignee: row.assignee ?? '', column: row.column_name,
    started: !row.is_done && Boolean(Number(row.started)), done: Boolean(row.is_done), added: londonDay(row.created_at), start: row.start ?? '', due: row.due ?? '', finished: row.is_done && row.completed_at ? londonDay(row.completed_at) : '',
  }));
}

export type PersonProgress = { name: string; now: PlanTask[]; due: PlanTask[]; late: PlanTask[]; added: PlanTask[]; finished: PlanTask[]; week: number; open: number; total: number; done: number };
export type ProjectProgress = { id: number; name: string; colour: string; open: number; late: number; total: number; done: number };
export type TeamProgress = { day: string; people: PersonProgress[]; projects: ProjectProgress[] };

/**
 * Who is doing what. `team` are the people to show even with nothing to do; anyone else with open tasks is
 * added, and '' stands for tasks nobody has. `added` are tasks put on a board today: the boards don't record
 * when a task was given to someone.
 */
export async function teamProgress(team: string[]): Promise<TeamProgress> {
  type Count = Row<{ project_id: number; assignee: string | null; total: number; done: number }>;
  const [plan, [counts], [projects]] = await Promise.all([
    listPlan(8),
    db().query<Count[]>('SELECT t.project_id, t.assignee, COUNT(*) AS total, SUM(c.is_done) AS done FROM tasks t JOIN task_columns c ON c.id = t.column_id GROUP BY t.project_id, t.assignee'),
    db().query<Row<{ id: number; name: string; colour: string }>[]>('SELECT id, name, colour FROM task_projects ORDER BY is_inbox, sort_order, id'),
  ]);
  const day = londonDay(), midday = new Date(`${day}T12:00:00Z`), monday = new Date(midday.getTime() - ((midday.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  const late = (task: PlanTask) => !task.done && task.due !== '' && task.due < day;
  const sum = (rows: Count[]) => { const total = rows.reduce((n, row) => n + Number(row.total), 0), done = rows.reduce((n, row) => n + Number(row.done), 0); return { total, done, open: total - done }; };
  // Names are matched as the database does, without regard to capitals.
  const key = (name: string | null) => (name ?? '').toLowerCase(), names = new Map(team.map(name => [key(name), name]));
  for (const task of plan) if (!task.done && !names.has(key(task.assignee))) names.set(key(task.assignee), task.assignee);
  const people = [...names].sort(([a], [b]) => Number(a === '') - Number(b === '')).map(([id, name]) => {
    const own = plan.filter(task => key(task.assignee) === id), open = own.filter(task => !task.done);
    return {
      name, now: open.filter(task => task.started), due: open.filter(task => task.due === day), late: open.filter(late), added: own.filter(task => task.added === day),
      finished: own.filter(task => task.finished === day), week: own.filter(task => task.finished >= monday).length, ...sum(counts.filter(row => key(row.assignee) === id)),
    };
  });
  return { day, people, projects: projects.map(item => ({ ...item, late: plan.filter(task => task.projectId === item.id && late(task)).length, ...sum(counts.filter(row => row.project_id === item.id)) })) };
}

/** What the board on the wall shows. */
export type TeamBoard = { due: number; late: number; finished: number; people: { name: string; now: string; open: number; late: number; finished: number; total: number; done: number }[] };
export async function teamBoard(team: string[]): Promise<TeamBoard> {
  const { people } = await teamProgress(team), count = (list: 'due' | 'late' | 'finished') => people.reduce((n, person) => n + person[list].length, 0);
  return {
    due: count('due'), late: count('late'), finished: count('finished'),
    people: people.filter(person => person.name).map(person => ({ name: person.name, now: (person.late[0] ?? person.now[0] ?? person.due[0])?.title ?? '', open: person.open, late: person.late.length, finished: person.finished.length, total: person.total, done: person.done })),
  };
}
