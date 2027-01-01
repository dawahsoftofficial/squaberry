import 'server-only';
import type { RowDataPacket } from 'mysql2/promise';
import { londonToUtc } from '@/app/admin/(panel)/money';
import { db } from './db';
import { londonDay } from './visits';

// Work reports (/admin/reports): what was finished on a project between two days, with the time it took and
// what it comes to. Only cards are listed, as on a client's board; the time on their child tasks is added in.

type Row<T> = T & RowDataPacket;
export type ReportProject = { id: number; name: string; finished: number; rate: number | null; currency: string };
export type ReportTask = {
  id: number; title: string; notes: string; person: string; /** London day, '' if it was finished before days were kept. */ day: string;
  minutes: number | null; estimated: boolean; childMinutes: number; childEstimated: boolean;
};

export async function listReportProjects(): Promise<ReportProject[]> {
  const [rows] = await db().query<Row<ReportProject>[]>(
    `SELECT p.id, p.name, p.hourly_rate AS rate, p.rate_currency AS currency,
       (SELECT COUNT(*) FROM tasks t JOIN task_columns c ON c.id = t.column_id WHERE t.project_id = p.id AND t.parent_id IS NULL AND c.is_done = 1) AS finished
     FROM task_projects p WHERE p.is_inbox = 0 ORDER BY p.sort_order, p.id`,
  );
  return rows.map(row => ({ id: row.id, name: row.name, finished: Number(row.finished), rate: row.rate, currency: row.currency }));
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Finished cards, oldest first. Leave out the days for everything. */
export async function reportTasks(projectId: number, range: { from: string; to: string } | null): Promise<ReportTask[]> {
  const between = range ? [londonToUtc(range.from, '00:00'), londonToUtc(nextDay(range.to), '00:00')] : [];
  const [rows] = await db().query<Row<{ id: number; title: string; notes: string | null; assignee: string | null; completed_at: Date | null; minutes: number | null; minutes_estimated: number; child_minutes: number | null; child_estimated: number | null }>[]>(
    `SELECT t.id, t.title, t.notes, t.assignee, t.completed_at, t.minutes, t.minutes_estimated,
       (SELECT SUM(k.minutes) FROM tasks k WHERE k.parent_id = t.id) AS child_minutes,
       (SELECT MAX(k.minutes_estimated) FROM tasks k WHERE k.parent_id = t.id) AS child_estimated
     FROM tasks t JOIN task_columns c ON c.id = t.column_id
     WHERE t.project_id = ? AND t.parent_id IS NULL AND c.is_done = 1${range ? ' AND t.completed_at >= ? AND t.completed_at < ?' : ''}
     ORDER BY t.completed_at, t.id LIMIT 1000`,
    [projectId, ...between],
  );
  return rows.map(row => ({
    id: row.id, title: row.title, notes: row.notes ?? '',
    person: row.assignee === 'Admin' ? 'Squaberry' : row.assignee ?? '', // the team's shared login means nothing to a client
    day: row.completed_at ? londonDay(new Date(row.completed_at)) : '',
    minutes: row.minutes, estimated: Boolean(row.minutes_estimated), childMinutes: Number(row.child_minutes ?? 0), childEstimated: Boolean(row.child_estimated),
  }));
}

export async function setProjectRate(projectId: number, pence: number | null, currency: string): Promise<void> {
  await db().execute('UPDATE task_projects SET hourly_rate = ?, rate_currency = ? WHERE id = ? AND is_inbox = 0', [pence, currency, projectId]);
}
