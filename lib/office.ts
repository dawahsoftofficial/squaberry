import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { actorName, canOpen, hasFullAccess, type AdminAccess } from './auth';
import { listTeamUsers } from './data';
import { db } from './db';
import { cleanLook, DEFAULT_LOOK, isRoom, ROOMS, type OfficeLook } from './office-live/layout.mjs';
import { makeTicket } from './office-live/ticket.mjs';
import { teamBoard, type TeamBoard } from './task-plan';
import { londonDay } from './visits';

// The Squaberry Office (/admin/office): who has which room and how their avatar looks (office_people), and
// each room's to-dos, read from the task boards. Who is where, knocks and chat are in the live service
// (scripts/office-live.mjs) and never reach the database.

type Row<T> = T & RowDataPacket;
export type OfficeTodo = { id: number; title: string; project: string; projectId: number; columnId: number; due: string; done: boolean; late: boolean };
/** `next`: nothing is due or started, so these are simply the first few tasks waiting. */
export type OfficeDay = { tasks: OfficeTodo[]; next: boolean };
export type OfficePerson = { id: number; name: string; room: string | null; look: OfficeLook };
export type OfficeState = { me: OfficePerson & { isNew: boolean }; rooms: { id: string; owner: { id: number; name: string } | null }[]; days: Record<number, OfficeDay>; /** Only for the site admin and Administrators: the board on the wall of their own room. */ team?: TeamBoard; ticket: string };

export const officeId = (access: AdminAccess) => (access.kind === 'admin' ? 0 : access.id);
const roomId = (number: number | null) => (number ? `r${number}` : null);

/** Everyone who can open Tasks, by id (0 is the site admin). */
async function officeTeam(): Promise<Map<number, string>> {
  const users = (await listTeamUsers()).filter(user => user.active && canOpen({ kind: 'team', id: user.id, role: user.role }, 'tasks'));
  return new Map([[0, 'Admin'], ...users.map(user => [user.id, user.name] as [number, string])]);
}

type SavedPerson = { user_id: number; room: number | null; skin: number; top: number; hat: string };
async function savedPeople(): Promise<SavedPerson[]> {
  const [rows] = await db().query<Row<SavedPerson>[]>('SELECT user_id, room, skin, top_colour AS top, hat FROM office_people');
  return rows;
}

export async function officeState(access: AdminAccess): Promise<OfficeState> {
  const [team, saved, name] = await Promise.all([officeTeam(), savedPeople(), actorName(access)]);
  const id = officeId(access), mine = saved.find(row => row.user_id === id);
  // A room whose owner's login was switched off, or can't open Tasks any more, counts as free.
  const rooms = ROOMS.map(room => {
    const row = saved.find(item => roomId(item.room) === room.id && team.has(item.user_id));
    return { id: room.id, owner: row ? { id: row.user_id, name: team.get(row.user_id)! } : null };
  });
  const owners = new Map(rooms.flatMap(room => (room.owner ? [[room.owner.id, room.owner.name] as [number, string]] : [])));
  owners.set(id, name);
  const me = { id, name, room: roomId(mine?.room ?? null), look: mine ? cleanLook(mine) : DEFAULT_LOOK };
  const [days, board] = await Promise.all([officeDays(owners), hasFullAccess(access) ? teamBoard([...team.values()]) : undefined]);
  return { me: { ...me, isNew: !mine }, rooms, days, team: board, ticket: makeTicket(me, process.env.ADMIN_SESSION_SECRET ?? '') };
}

/** Today for each person: late, due today, started, then finished today. */
async function officeDays(people: Map<number, string>): Promise<Record<number, OfficeDay>> {
  const names = [...new Set(people.values())], today = londonDay();
  const [rows] = await db().query<Row<{ id: number; title: string; project: string; project_id: number; column_id: number; assignee: string; due: string | null; is_done: number; completed_at: Date | null; started: number }>[]>(
    `SELECT t.id, t.title, p.name AS project, t.project_id, t.column_id, t.assignee, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due, c.is_done, t.completed_at,
       c.sort_order > (SELECT MIN(f.sort_order) FROM task_columns f WHERE f.project_id = t.project_id) AS started
     FROM tasks t JOIN task_columns c ON c.id = t.column_id JOIN task_projects p ON p.id = t.project_id
     WHERE t.assignee IN (?) AND (c.is_done = 0 OR t.completed_at > UTC_TIMESTAMP() - INTERVAL 2 DAY)
     ORDER BY t.due_date IS NULL, t.due_date, c.sort_order DESC, t.position, t.id LIMIT 1000`,
    [names],
  );
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return Object.fromEntries([...people].map(([id, name]) => {
    const own = rows.filter(row => same(row.assignee, name));
    const todo = (row: (typeof rows)[number]): OfficeTodo => ({ id: row.id, title: row.title, project: row.project, projectId: row.project_id, columnId: row.column_id, due: row.due ?? '', done: Boolean(row.is_done), late: !row.is_done && Boolean(row.due && row.due < today) });
    const open = own.filter(row => !row.is_done), current = open.filter(row => (row.due && row.due <= today) || Number(row.started));
    const done = own.filter(row => row.is_done && row.completed_at && londonDay(row.completed_at) === today);
    const next = !current.length && !done.length;
    return [id, { next, tasks: (next ? open.slice(0, 3) : [...current.slice(0, 20), ...done.slice(0, 10)]).map(todo) }];
  }));
}

/** Saves someone's room (null for none) and look. False when somebody else has that room. */
export async function saveOfficePerson(access: AdminAccess, room: string | null, look: OfficeLook): Promise<boolean> {
  const id = officeId(access), number = room && isRoom(room) ? Number(room.slice(1)) : null;
  if (number) {
    const team = await officeTeam(), holder = (await savedPeople()).find(row => row.room === number);
    if (holder && holder.user_id !== id) {
      if (team.has(holder.user_id)) return false;
      await db().execute('UPDATE office_people SET room = NULL WHERE user_id = ? AND room = ?', [holder.user_id, number]);
    }
  }
  try {
    // Not ON DUPLICATE KEY UPDATE: the room is unique too, so a clash would change the other person's row.
    await db().execute('INSERT IGNORE INTO office_people (user_id) VALUES (?)', [id]);
    await db().execute<ResultSetHeader>('UPDATE office_people SET room = ?, skin = ?, top_colour = ?, hat = ? WHERE user_id = ?', [number, look.skin, look.top, look.hat, id]);
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return false;
    throw error;
  }
}

/** The task's project and column, if it is this person's own. */
export async function ownTask(taskId: number, name: string): Promise<{ projectId: number; columnId: number } | null> {
  const [rows] = await db().execute<Row<{ project_id: number; column_id: number }>[]>('SELECT project_id, column_id FROM tasks WHERE id = ? AND assignee = ? AND column_id IS NOT NULL', [taskId, name]);
  return rows[0] ? { projectId: rows[0].project_id, columnId: rows[0].column_id } : null;
}
