import 'server-only';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { hasFullAccess, type AdminAccess } from './auth';
import { db } from './db';
import { BIN_DAYS, joinName, nameParts, slug, type NameParts, type Place } from './drive-rules';
import { deletePrivateObject } from './spaces';
import { roleOpensLocked } from './team-roles';

// The drive: each task project's notes, folders and files. Folders are a view of the database; the
// objects in Spaces keep random names. A file on a task is an ordinary task attachment
// (task_attachments), so Tasks and the drive always show the same ones; files that belong to the
// project itself or to a folder are in drive_files. A file's `ref` is a<attachment id> or d<file id>.

type Row<T> = T & RowDataPacket;
type Runner = PoolConnection | ReturnType<typeof db>;

/** Who is looking: whether they may open locked folders, and whether it's Claude (nothing hidden or locked). */
export type Viewer = { locked: boolean; claude?: boolean };
export const viewerFor = (access: AdminAccess): Viewer => ({ locked: hasFullAccess(access) || (access.kind === 'team' && roleOpensLocked(access.role)) });

export type DriveProject = { id: number; name: string; colour: string; inbox: boolean };
export type DriveTask = { id: number; projectId: number; parentId: number | null; title: string; column: string; done: boolean };
export type DriveFolder = { id: number; projectId: number; name: string; locked: boolean };
export type DriveFile = {
  ref: string;
  projectId: number;
  /** What it belongs to. A child task's files are listed in its card's folder (`folder`). */
  place: Place;
  folder: Place;
  placeName: string;
  original: string;
  name: NameParts;
  mime: string;
  size: number;
  by: string;
  at: string;
  hidden: boolean;
  locked: boolean;
};
export type DriveNote = { id: number; projectId: number; place: Place; folder: Place; placeName: string; first: boolean; title: string; excerpt: string; by: string; at: string; locked: boolean };
export type Drive = { projects: DriveProject[]; tasks: DriveTask[]; folders: DriveFolder[]; files: DriveFile[]; notes: DriveNote[] };

const iso = (value: unknown) => new Date(value as string).toISOString();

async function transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// --- Reading -------------------------------------------------------------------------------------

type FileRow = { ref: string; id: number; project_id: number; task_id: number | null; folder_id: number | null; name: string; mime: string; size: number; uploaded_by: string; created_at: string; hidden: number };

/** Everything in one project's drive, or in every project's, leaving out what the viewer may not see. */
export async function loadDrive(viewer: Viewer, projectId?: number): Promise<Drive> {
  const only = (column: string) => (projectId ? `WHERE ${column} = ?` : '');
  const values = projectId ? [projectId] : [];
  const [[projectRows], [taskRows], [folderRows], [attachmentRows], [fileRows], [noteRows]] = await Promise.all([
    db().query<RowDataPacket[]>(`SELECT id, name, colour, is_inbox FROM task_projects ${only('id')} ORDER BY is_inbox, sort_order, id`, values),
    db().query<RowDataPacket[]>(`SELECT t.id, t.project_id, t.parent_id, t.title, c.name AS column_name, c.is_done FROM tasks t LEFT JOIN task_columns c ON c.id = t.column_id ${only('t.project_id')} ORDER BY t.position, t.id`, values),
    db().query<RowDataPacket[]>(`SELECT id, project_id, name, locked FROM drive_folders ${only('project_id')} ORDER BY name, id`, values),
    db().query<Row<FileRow>[]>(`SELECT CONCAT('a', a.id) AS ref, a.id, t.project_id, a.task_id, NULL AS folder_id, a.name, a.mime, a.size, a.uploaded_by, a.created_at, a.hidden_from_claude AS hidden FROM task_attachments a JOIN tasks t ON t.id = a.task_id ${only('t.project_id')}`, values),
    db().query<Row<FileRow>[]>(`SELECT CONCAT('d', id) AS ref, id, project_id, NULL AS task_id, folder_id, name, mime, size, uploaded_by, created_at, hidden_from_claude AS hidden FROM drive_files ${only('project_id')}`, values),
    db().query<RowDataPacket[]>(`SELECT id, project_id, task_id, folder_id, is_first, title, LEFT(body, 500) AS excerpt, updated_by, updated_at FROM drive_notes WHERE NOT (body = '' AND (title = '' OR is_first = 1)) ${projectId ? 'AND project_id = ?' : ''} ORDER BY is_first DESC, updated_at DESC, id DESC`, values),
  ]);

  const projects = projectRows.map((row): DriveProject => ({ id: row.id, name: row.name, colour: row.colour, inbox: Boolean(row.is_inbox) }));
  const tasks = taskRows.map((row): DriveTask => ({ id: row.id, projectId: row.project_id, parentId: row.parent_id, title: row.title, column: row.column_name ?? 'To do', done: Boolean(row.is_done) }));
  const folders = folderRows.map((row): DriveFolder => ({ id: row.id, projectId: row.project_id, name: row.name, locked: Boolean(row.locked) }));
  const projectName = new Map(projects.map(item => [item.id, item.name]));
  const taskById = new Map(tasks.map(item => [item.id, item]));
  const folderById = new Map(folders.map(item => [item.id, item]));

  const where = (taskId: number | null, folderId: number | null) => {
    const task = taskId ? taskById.get(taskId) : undefined;
    const folder = folderId ? folderById.get(folderId) : undefined;
    if (task) return { place: `t${task.id}`, folder: `t${task.parentId ?? task.id}`, placeName: task.title, locked: false };
    if (folder) return { place: `f${folder.id}`, folder: `f${folder.id}`, placeName: folder.name, locked: folder.locked };
    return { place: '', folder: '', placeName: '', locked: false };
  };
  const visible = (item: { locked: boolean }) => !item.locked || (viewer.locked && !viewer.claude);

  // The oldest file keeps the plain name, and later ones that would share it get -2, -3… Counted before
  // anything is left out, so a file has the same name whoever is looking.
  const used = new Set<string>();
  const files = [...attachmentRows, ...fileRows]
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id)
    .map((row): DriveFile => {
      const spot = where(row.task_id, row.folder_id);
      let copy = 1;
      let name = nameParts(projectName.get(row.project_id) ?? '', spot.placeName, row.name);
      while (used.has(`${row.project_id}/${joinName(name)}`)) name = nameParts(projectName.get(row.project_id) ?? '', spot.placeName, row.name, ++copy);
      used.add(`${row.project_id}/${joinName(name)}`);
      return { ref: row.ref, projectId: row.project_id, ...spot, original: row.name, name, mime: row.mime, size: row.size, by: row.uploaded_by, at: iso(row.created_at), hidden: Boolean(row.hidden) };
    })
    .filter(file => visible(file) && !(viewer.claude && file.hidden))
    .reverse();

  const notes = noteRows
    .map((row): DriveNote => ({ id: row.id, projectId: row.project_id, ...where(row.task_id, row.folder_id), first: Boolean(row.is_first), title: row.title, excerpt: plainText(row.excerpt), by: row.updated_by, at: iso(row.updated_at) }))
    .filter(visible);
  return { projects, tasks, folders: folders.filter(visible), files, notes };
}

/** Markdown as one line of plain text, for a note's preview. */
const plainText = (markdown: string) => markdown.replace(/^\s*(#{1,6}|- \[[ x]\]|-)\s+/gm, '').replace(/\*\*/g, '').replace(/\s*\n+\s*/g, ' · ').trim();

/** One file as it is shown to this viewer, with where it's stored. Null if it's gone or not theirs to open. */
export async function getDriveFile(ref: string, viewer: Viewer): Promise<(DriveFile & { key: string }) | null> {
  const match = /^([ad])([1-9]\d{0,9})$/.exec(ref);
  if (!match) return null;
  const [rows] = await db().execute<RowDataPacket[]>(
    match[1] === 'a'
      ? 'SELECT a.object_key, t.project_id FROM task_attachments a JOIN tasks t ON t.id = a.task_id WHERE a.id = ?'
      : 'SELECT object_key, project_id FROM drive_files WHERE id = ?',
    [Number(match[2])],
  );
  if (!rows[0]) return null;
  const file = (await loadDrive(viewer, rows[0].project_id)).files.find(item => item.ref === ref);
  return file ? { ...file, key: rows[0].object_key } : null;
}

/** The names a task's attachments have in the drive, by attachment id. */
export async function attachmentNames(taskId: number): Promise<Map<number, string>> {
  const [rows] = await db().execute<RowDataPacket[]>('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
  if (!rows[0]) return new Map();
  const { files } = await loadDrive({ locked: false }, rows[0].project_id);
  return new Map(files.filter(file => file.place === `t${taskId}`).map(file => [Number(file.ref.slice(1)), joinName(file.name)]));
}

/** `names` is every project's name by id, for saying where something is. */
export type Found = { names: [number, string][]; projects: DriveProject[]; folders: { place: Place; projectId: number; name: string; locked: boolean }[]; notes: DriveNote[]; files: DriveFile[] };

/** Searches file names (new and original), folder and task names, and what's written in notes. */
export async function searchDrive(query: string, viewer: Viewer, projectId?: number, limit = 40): Promise<Found> {
  const low = query.trim().toLowerCase();
  const drive = await loadDrive(viewer, projectId);
  const names = drive.projects.map((item): [number, string] => [item.id, item.name]);
  if (!low) return { names, projects: [], folders: [], notes: [], files: [] };
  const has = (...values: string[]) => values.some(value => value.toLowerCase().includes(low));
  const like = `%${low.replace(/[\\%_]/g, '\\$&')}%`;
  const [inBody] = await db().query<RowDataPacket[]>(
    `SELECT id, SUBSTRING(body, GREATEST(1, CAST(LOCATE(?, LOWER(body)) AS SIGNED) - 60), 400) AS around FROM drive_notes WHERE body LIKE ? ${projectId ? 'AND project_id = ?' : ''}`,
    projectId ? [low, like, projectId] : [low, like],
  );
  const around = new Map(inBody.map(row => [row.id as number, plainText(row.around)]));
  const inUse = new Set([...drive.files, ...drive.notes].map(item => item.folder));
  return {
    names,
    projects: projectId ? [] : drive.projects.filter(item => has(item.name)),
    folders: [
      ...drive.tasks.filter(task => has(task.title) && inUse.has(`t${task.id}`)).map(task => ({ place: `t${task.id}`, projectId: task.projectId, name: task.title, locked: false })),
      ...drive.folders.filter(folder => has(folder.name)).map(folder => ({ place: `f${folder.id}`, projectId: folder.projectId, name: folder.name, locked: folder.locked })),
    ].slice(0, limit),
    notes: drive.notes.filter(note => has(note.title) || around.has(note.id)).map(note => ({ ...note, excerpt: around.get(note.id) ?? note.excerpt })).slice(0, limit),
    files: drive.files.filter(file => has(joinName(file.name), file.original, file.placeName)).slice(0, limit),
  };
}

/** Bytes held for the drive, the bin included. */
export async function driveSize(): Promise<number> {
  const [rows] = await db().query<RowDataPacket[]>(
    'SELECT (SELECT COALESCE(SUM(size), 0) FROM task_attachments) + (SELECT COALESCE(SUM(size), 0) FROM drive_files) + (SELECT COALESCE(SUM(size), 0) FROM drive_bin) AS total',
  );
  return Number(rows[0]?.total ?? 0);
}

// --- Places --------------------------------------------------------------------------------------

/** The task or folder behind a place, if it's in this project and the viewer may use it. */
async function findPlace(projectId: number, place: Place, viewer: Viewer, runner: Runner = db()): Promise<{ taskId: number | null; folderId: number | null; name: string; locked: boolean } | null> {
  if (!place) {
    const [rows] = await runner.execute<RowDataPacket[]>('SELECT 1 FROM task_projects WHERE id = ?', [projectId]);
    return rows[0] ? { taskId: null, folderId: null, name: '', locked: false } : null;
  }
  const id = Number(place.slice(1));
  if (place[0] === 't') {
    const [rows] = await runner.execute<RowDataPacket[]>('SELECT title FROM tasks WHERE id = ? AND project_id = ?', [id, projectId]);
    return rows[0] ? { taskId: id, folderId: null, name: rows[0].title, locked: false } : null;
  }
  const [rows] = await runner.execute<RowDataPacket[]>('SELECT name, locked FROM drive_folders WHERE id = ? AND project_id = ?', [id, projectId]);
  if (!rows[0] || (rows[0].locked && !viewer.locked)) return null;
  return { taskId: null, folderId: id, name: rows[0].name, locked: Boolean(rows[0].locked) };
}

export const placeExists = async (projectId: number, place: Place, viewer: Viewer) => (await findPlace(projectId, place, viewer)) !== null;

export async function createFolder(projectId: number, name: string, locked: boolean, by: string): Promise<number | null> {
  const [result] = await db().execute<ResultSetHeader>(
    'INSERT INTO drive_folders (project_id, name, locked, created_by) SELECT id, ?, ?, ? FROM task_projects WHERE id = ?',
    [name, locked ? 1 : 0, by, projectId],
  );
  return result.insertId || null;
}

export async function updateFolder(id: number, name: string, locked: boolean, viewer: Viewer): Promise<boolean> {
  // People who can't open locked folders can't reach one here, and can't lock an open one either.
  const [result] = await db().execute<ResultSetHeader>(
    `UPDATE drive_folders SET name = ?${viewer.locked ? ', locked = ?' : ''} WHERE id = ?${viewer.locked ? '' : ' AND locked = 0'}`,
    viewer.locked ? [name, locked ? 1 : 0, id] : [name, id],
  );
  // What was deleted from a folder that is now locked is locked in the bin too.
  if (viewer.locked && locked) await db().execute("UPDATE drive_bin SET locked = 1 WHERE place = CONCAT('f', ?)", [id]);
  return result.affectedRows === 1;
}

/** Deletes a folder; its files and notes go to the bin. */
export async function deleteFolder(id: number, viewer: Viewer, by: string): Promise<boolean> {
  return transaction(async connection => {
    const [rows] = await connection.execute<RowDataPacket[]>('SELECT locked FROM drive_folders WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0] || (rows[0].locked && !viewer.locked)) return false;
    await toBin(connection, { files: 'f.folder_id = ?', notes: 'n.folder_id = ?' }, [id], by);
    await connection.execute('DELETE FROM drive_folders WHERE id = ?', [id]);
    return true;
  });
}

// --- Files ---------------------------------------------------------------------------------------

export type NewFile = { projectId: number; place: Place; name: string; key: string; mime: string; size: number; sha256: string; by: string };

/** Records a stored file. Returns its ref, or null if the place has gone. */
export async function addDriveFile(input: NewFile, viewer: Viewer): Promise<string | null> {
  const spot = await findPlace(input.projectId, input.place, viewer);
  if (!spot) return null;
  const common = [input.name, input.key, input.mime, input.size, input.by, input.sha256];
  if (spot.taskId) {
    const [result] = await db().execute<ResultSetHeader>('INSERT INTO task_attachments (name, object_key, mime, size, uploaded_by, sha256, task_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [...common, spot.taskId]);
    return `a${result.insertId}`;
  }
  const [result] = await db().execute<ResultSetHeader>('INSERT INTO drive_files (name, object_key, mime, size, uploaded_by, sha256, project_id, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [...common, input.projectId, spot.folderId]);
  return `d${result.insertId}`;
}

/**
 * The ref of a file with the same contents already in the project (or on one task, with `taskId`).
 * Attachments from before contents were recorded match by original name and size.
 */
export async function findSameFile(projectId: number, input: { sha256: string; name: string; size: number }, taskId?: number): Promise<string | null> {
  const same = '(x.sha256 = ? OR (x.sha256 IS NULL AND x.name = ? AND x.size = ?))';
  const values = [input.sha256, input.name, input.size];
  const [attached] = await db().execute<RowDataPacket[]>(
    `SELECT x.id FROM task_attachments x JOIN tasks t ON t.id = x.task_id WHERE ${same} AND t.project_id = ?${taskId ? ' AND x.task_id = ?' : ''} ORDER BY x.id LIMIT 1`,
    [...values, projectId, ...(taskId ? [taskId] : [])],
  );
  if (attached[0]) return `a${attached[0].id}`;
  if (taskId) return null;
  const [own] = await db().execute<RowDataPacket[]>(`SELECT x.id FROM drive_files x WHERE ${same} AND x.project_id = ? ORDER BY x.id LIMIT 1`, [...values, projectId]);
  return own[0] ? `d${own[0].id}` : null;
}

/** Moves a file to another task or folder of its project. Returns its new ref. The stored object stays where it is. */
export async function moveDriveFile(ref: string, place: Place, viewer: Viewer): Promise<string | null> {
  const file = await getDriveFile(ref, viewer);
  if (!file) return null;
  if (file.place === place) return ref;
  return transaction(async connection => {
    const spot = await findPlace(file.projectId, place, viewer, connection);
    if (!spot) return null;
    const id = Number(ref.slice(1));
    const from = ref[0] === 'a' ? 'task_attachments' : 'drive_files';
    if (ref[0] === 'a' && spot.taskId) { await connection.execute('UPDATE task_attachments SET task_id = ? WHERE id = ?', [spot.taskId, id]); return ref; }
    if (ref[0] === 'd' && !spot.taskId) { await connection.execute('UPDATE drive_files SET folder_id = ? WHERE id = ?', [spot.folderId, id]); return ref; }
    const columns = 'name, object_key, mime, size, uploaded_by, created_at, sha256, hidden_from_claude';
    const [added] = spot.taskId
      ? await connection.execute<ResultSetHeader>(`INSERT INTO task_attachments (${columns}, task_id) SELECT ${columns}, ? FROM ${from} WHERE id = ?`, [spot.taskId, id])
      : await connection.execute<ResultSetHeader>(`INSERT INTO drive_files (${columns}, project_id, folder_id) SELECT ${columns}, ?, ? FROM ${from} WHERE id = ?`, [file.projectId, spot.folderId, id]);
    if (!added.affectedRows) return null;
    await connection.execute(`DELETE FROM ${from} WHERE id = ?`, [id]);
    return `${spot.taskId ? 'a' : 'd'}${added.insertId}`;
  });
}

export async function hideFromClaude(ref: string, hidden: boolean, viewer: Viewer): Promise<boolean> {
  if (!(await getDriveFile(ref, viewer))) return false;
  await db().execute(`UPDATE ${ref[0] === 'a' ? 'task_attachments' : 'drive_files'} SET hidden_from_claude = ? WHERE id = ?`, [hidden ? 1 : 0, Number(ref.slice(1))]);
  return true;
}

// --- Notes ---------------------------------------------------------------------------------------

export type FullNote = { id: number; projectId: number; place: Place; first: boolean; title: string; body: string; version: number; by: string; at: string; locked: boolean };

const KEEP_VERSIONS = 20;
const VERSION_GAP_MINUTES = 10;

export async function getNote(id: number, viewer: Viewer, runner: Runner = db(), lock = false): Promise<FullNote | null> {
  const [rows] = await runner.execute<RowDataPacket[]>(
    `SELECT n.*, f.locked FROM drive_notes n LEFT JOIN drive_folders f ON f.id = n.folder_id WHERE n.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  const row = rows[0];
  if (!row || (row.locked && (!viewer.locked || viewer.claude))) return null;
  return { id: row.id, projectId: row.project_id, place: row.task_id ? `t${row.task_id}` : row.folder_id ? `f${row.folder_id}` : '', first: Boolean(row.is_first), title: row.title, body: row.body, version: row.version, by: row.updated_by, at: iso(row.updated_at), locked: Boolean(row.locked) };
}

export async function getFirstNote(projectId: number, viewer: Viewer): Promise<FullNote | null> {
  const [rows] = await db().execute<RowDataPacket[]>('SELECT id FROM drive_notes WHERE project_id = ? AND is_first = 1 ORDER BY id LIMIT 1', [projectId]);
  return rows[0] ? getNote(rows[0].id, viewer) : null;
}

/** Makes an empty note. A project has one "Start here" note, so asking for a second returns the first. */
export async function createNote(input: { projectId: number; place: Place; first?: boolean; by: string }, viewer: Viewer): Promise<number | null> {
  return transaction(async connection => {
    await connection.execute('SELECT id FROM task_projects WHERE id = ? FOR UPDATE', [input.projectId]);
    const spot = await findPlace(input.projectId, input.first ? '' : input.place, viewer, connection);
    if (!spot) return null;
    if (input.first) {
      const [existing] = await connection.execute<RowDataPacket[]>('SELECT id FROM drive_notes WHERE project_id = ? AND is_first = 1 LIMIT 1', [input.projectId]);
      if (existing[0]) return existing[0].id as number;
    }
    const [result] = await connection.execute<ResultSetHeader>(
      "INSERT INTO drive_notes (project_id, task_id, folder_id, is_first, title, body, created_by, updated_by) VALUES (?, ?, ?, ?, ?, '', ?, ?)",
      [input.projectId, spot.taskId, spot.folderId, input.first ? 1 : 0, input.first ? 'Start here' : '', input.by, input.by],
    );
    return result.insertId;
  });
}

/**
 * Saves a note if nobody else has since `version`; otherwise says whose version is there now. What was
 * there before is kept as an earlier version, at most one every ten minutes per person, the last 20.
 */
export async function saveNote(id: number, input: { title: string; body: string; version: number; by: string; /** Always keep what this replaces. */ keep?: boolean }, viewer: Viewer): Promise<{ version: number } | { conflict: FullNote } | null> {
  return transaction(async connection => {
    const note = await getNote(id, viewer, connection, true);
    if (!note) return null;
    if (note.version !== input.version) return { conflict: note };
    if (note.title === input.title && note.body === input.body) return { version: note.version };
    const [recent] = await connection.execute<RowDataPacket[]>(
      `SELECT 1 FROM drive_note_versions WHERE note_id = ? AND created_at > DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${VERSION_GAP_MINUTES} MINUTE) LIMIT 1`,
      [id],
    );
    if (note.body && (input.keep || !recent.length || note.by !== input.by)) {
      await connection.execute('INSERT INTO drive_note_versions (note_id, title, body, saved_by, saved_at) SELECT id, title, body, updated_by, updated_at FROM drive_notes WHERE id = ?', [id]);
      const [old] = await connection.query<RowDataPacket[]>('SELECT id FROM drive_note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 1000 OFFSET ?', [id, KEEP_VERSIONS]);
      if (old.length) await connection.query('DELETE FROM drive_note_versions WHERE id IN (?)', [old.map(row => row.id)]);
    }
    await connection.execute('UPDATE drive_notes SET title = ?, body = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE id = ?', [input.title, input.body, input.by, id]);
    return { version: note.version + 1 };
  });
}

export type NoteVersion = { id: number; title: string; body: string; by: string; at: string };

export async function listNoteVersions(id: number, viewer: Viewer): Promise<NoteVersion[]> {
  if (!(await getNote(id, viewer))) return [];
  const [rows] = await db().execute<RowDataPacket[]>('SELECT id, title, body, saved_by, saved_at FROM drive_note_versions WHERE note_id = ? ORDER BY id DESC', [id]);
  return rows.map(row => ({ id: row.id, title: row.title, body: row.body, by: row.saved_by, at: iso(row.saved_at) }));
}

export async function moveNote(id: number, place: Place, viewer: Viewer): Promise<boolean> {
  const note = await getNote(id, viewer);
  const spot = note && !note.first ? await findPlace(note.projectId, place, viewer) : null;
  if (!spot) return false;
  await db().execute('UPDATE drive_notes SET task_id = ?, folder_id = ? WHERE id = ?', [spot.taskId, spot.folderId, id]);
  return true;
}

/** A task's notes, for its popup. */
export async function listTaskNotes(taskId: number): Promise<{ id: number; title: string; by: string; at: string }[]> {
  const [rows] = await db().execute<RowDataPacket[]>("SELECT id, title, updated_by, updated_at FROM drive_notes WHERE task_id = ? AND (title <> '' OR body <> '') ORDER BY updated_at DESC", [taskId]);
  return rows.map(row => ({ id: row.id, title: row.title, by: row.updated_by, at: iso(row.updated_at) }));
}

// --- The bin -------------------------------------------------------------------------------------

type Which = { attachments?: string; files?: string; notes?: string };

/** Copies the matching rows into the bin and deletes them. Conditions use t (task), a, f and n; each takes `values`. */
async function toBin(connection: PoolConnection, which: Which, values: number[], by: string): Promise<number> {
  let moved = 0;
  if (which.attachments) {
    const [added] = await connection.execute<ResultSetHeader>(
      `INSERT INTO drive_bin (kind, project_id, project_name, place, place_name, title, made_by, made_at, object_key, mime, size, sha256, hidden_from_claude, deleted_by)
       SELECT 'file', p.id, p.name, CONCAT('t', t.id), t.title, a.name, a.uploaded_by, a.created_at, a.object_key, a.mime, a.size, a.sha256, a.hidden_from_claude, ?
       FROM task_attachments a JOIN tasks t ON t.id = a.task_id JOIN task_projects p ON p.id = t.project_id WHERE ${which.attachments}`,
      [by, ...values],
    );
    if (added.affectedRows) await connection.execute(`DELETE a FROM task_attachments a JOIN tasks t ON t.id = a.task_id WHERE ${which.attachments}`, values);
    moved += added.affectedRows;
  }
  if (which.files) {
    const [added] = await connection.execute<ResultSetHeader>(
      `INSERT INTO drive_bin (kind, project_id, project_name, place, place_name, locked, title, made_by, made_at, object_key, mime, size, sha256, hidden_from_claude, deleted_by)
       SELECT 'file', p.id, p.name, IF(d.id IS NULL, '', CONCAT('f', d.id)), COALESCE(d.name, ''), COALESCE(d.locked, 0), f.name, f.uploaded_by, f.created_at, f.object_key, f.mime, f.size, f.sha256, f.hidden_from_claude, ?
       FROM drive_files f JOIN task_projects p ON p.id = f.project_id LEFT JOIN drive_folders d ON d.id = f.folder_id WHERE ${which.files}`,
      [by, ...values],
    );
    if (added.affectedRows) await connection.execute(`DELETE f FROM drive_files f WHERE ${which.files}`, values);
    moved += added.affectedRows;
  }
  if (which.notes) {
    // An empty note isn't worth keeping.
    const [added] = await connection.execute<ResultSetHeader>(
      `INSERT INTO drive_bin (kind, project_id, project_name, place, place_name, locked, title, made_by, made_at, is_first, body, deleted_by)
       SELECT 'note', p.id, p.name, IF(t.id IS NOT NULL, CONCAT('t', t.id), IF(d.id IS NULL, '', CONCAT('f', d.id))), COALESCE(t.title, d.name, ''), COALESCE(d.locked, 0), n.title, n.updated_by, n.updated_at, n.is_first, n.body, ?
       FROM drive_notes n JOIN task_projects p ON p.id = n.project_id LEFT JOIN tasks t ON t.id = n.task_id LEFT JOIN drive_folders d ON d.id = n.folder_id
       WHERE NOT (n.body = '' AND (n.title = '' OR n.is_first = 1)) AND (${which.notes})`,
      [by, ...values],
    );
    await connection.execute(`DELETE n FROM drive_notes n LEFT JOIN tasks t ON t.id = n.task_id WHERE ${which.notes}`, values);
    moved += added.affectedRows;
  }
  return moved;
}

/** Puts a task's files and notes in the bin, its child tasks' included. Runs inside the caller's transaction. */
export const binTask = (connection: PoolConnection, taskId: number, by: string) =>
  toBin(connection, { attachments: '? IN (t.id, t.parent_id)', notes: '? IN (t.id, t.parent_id)' }, [taskId], by);

/** Puts everything in a project's drive in the bin. Runs inside the caller's transaction. */
export const binProject = (connection: PoolConnection, projectId: number, by: string) =>
  toBin(connection, { attachments: 't.project_id = ?', files: 'f.project_id = ?', notes: 'n.project_id = ?' }, [projectId], by);

export const binAttachment = (id: number, by: string) => transaction(connection => toBin(connection, { attachments: 'a.id = ?' }, [id], by));

export async function binFile(ref: string, viewer: Viewer, by: string): Promise<boolean> {
  if (!(await getDriveFile(ref, viewer))) return false;
  const id = Number(ref.slice(1));
  return (await transaction(connection => toBin(connection, ref[0] === 'a' ? { attachments: 'a.id = ?' } : { files: 'f.id = ?' }, [id], by))) > 0;
}

export async function binNote(id: number, viewer: Viewer, by: string): Promise<boolean> {
  if (!(await getNote(id, viewer))) return false;
  await transaction(connection => toBin(connection, { notes: 'n.id = ?' }, [id], by));
  return true;
}

export type BinItem = { id: number; kind: 'file' | 'note'; projectName: string; placeName: string; title: string; name: NameParts | null; mime: string; size: number; by: string; daysLeft: number; locked: boolean };

export async function listBin(viewer: Viewer): Promise<BinItem[]> {
  const [rows] = await db().execute<RowDataPacket[]>(
    `SELECT id, kind, project_name, place_name, title, mime, size, deleted_by, locked, DATEDIFF(DATE_ADD(deleted_at, INTERVAL ${BIN_DAYS} DAY), CURRENT_TIMESTAMP) AS days_left
     FROM drive_bin ${viewer.locked ? '' : 'WHERE locked = 0'} ORDER BY deleted_at DESC, id DESC LIMIT 500`,
  );
  return rows.map(row => ({
    id: row.id, kind: row.kind, projectName: row.project_name, placeName: row.place_name, title: row.title,
    name: row.kind === 'file' ? nameParts(row.project_name, row.place_name, row.title) : null,
    mime: row.mime ?? '', size: Number(row.size ?? 0), by: row.deleted_by, daysLeft: Math.max(0, Number(row.days_left)), locked: Boolean(row.locked),
  }));
}

export async function countBin(viewer: Viewer): Promise<number> {
  const [rows] = await db().execute<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM drive_bin ${viewer.locked ? '' : 'WHERE locked = 0'}`);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Puts something back where it was. If its task or folder has gone it goes to the project's own files;
 * if the project has gone, to "No project". Something from a locked folder always goes back into a
 * locked one, made again if need be, so deleting and putting back can't open it up.
 */
export async function restoreFromBin(id: number, viewer: Viewer, by: string): Promise<{ projectId: number; place: Place; where: string; moved: boolean } | null> {
  return transaction(async connection => {
    const [rows] = await connection.execute<RowDataPacket[]>('SELECT * FROM drive_bin WHERE id = ? FOR UPDATE', [id]);
    const item = rows[0];
    if (!item || (item.locked && !viewer.locked)) return null;
    const [homes] = await connection.execute<RowDataPacket[]>('SELECT id, name FROM task_projects WHERE id = ? OR is_inbox = 1 ORDER BY id = ? DESC LIMIT 1', [item.project_id, item.project_id]);
    if (!homes[0]) return null;
    const projectId = homes[0].id as number;
    let place = item.place as Place;
    let spot = projectId === item.project_id ? await findPlace(projectId, place, { locked: true }, connection) : null;
    if (item.locked && !spot?.locked) {
      const [made] = await connection.execute<ResultSetHeader>('INSERT INTO drive_folders (project_id, name, locked, created_by) VALUES (?, ?, 1, ?)', [projectId, String(item.place_name || 'Locked').slice(0, 60), by]);
      place = `f${made.insertId}`;
      spot = { taskId: null, folderId: made.insertId, name: item.place_name, locked: true };
    } else if (!spot || (spot.locked && !viewer.locked)) {
      place = '';
      spot = { taskId: null, folderId: null, name: '', locked: false };
    }
    if (item.kind === 'note') {
      const [first] = await connection.execute<RowDataPacket[]>('SELECT 1 FROM drive_notes WHERE project_id = ? AND is_first = 1 LIMIT 1', [projectId]);
      const isFirst = item.is_first && !first.length && projectId === item.project_id;
      await connection.execute(
        'INSERT INTO drive_notes (project_id, task_id, folder_id, is_first, title, body, created_by, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [projectId, spot.taskId, spot.folderId, isFirst ? 1 : 0, String(item.title).slice(0, 120), item.body ?? '', item.made_by, item.made_by, item.made_at],
      );
    } else {
      const values = [item.title, item.object_key, item.mime, item.size, item.made_by, item.made_at, item.sha256, item.hidden_from_claude];
      const columns = 'name, object_key, mime, size, uploaded_by, created_at, sha256, hidden_from_claude';
      if (spot.taskId) await connection.execute(`INSERT INTO task_attachments (${columns}, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...values, spot.taskId]);
      else await connection.execute(`INSERT INTO drive_files (${columns}, project_id, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...values, projectId, spot.folderId]);
    }
    await connection.execute('DELETE FROM drive_bin WHERE id = ?', [id]);
    return { projectId, place, where: spot.name || homes[0].name, moved: projectId !== item.project_id || place !== item.place };
  });
}

/** Removes objects from Spaces, then their bin rows; a row whose object can't be removed is tried again next time. */
async function destroy(rows: RowDataPacket[]): Promise<void> {
  for (const row of rows) {
    try {
      if (row.object_key) await deletePrivateObject(row.object_key);
      await db().execute('DELETE FROM drive_bin WHERE id = ?', [row.id]);
    } catch (error) {
      console.error('Could not delete a file from the bin:', row.id, error instanceof Error ? error.message : error);
    }
  }
}

/** Deletes everything in the bin for good. */
export async function emptyBin(): Promise<void> {
  const [rows] = await db().query<RowDataPacket[]>('SELECT id, object_key FROM drive_bin');
  await destroy(rows);
}

let lastSweep = 0;
/** Deletes what has been in the bin for 30 days. There's no timer: drive pages call it, at most once an hour. */
export async function sweepBin(): Promise<void> {
  if (Date.now() - lastSweep < 60 * 60 * 1000) return;
  lastSweep = Date.now();
  const [rows] = await db().query<RowDataPacket[]>(`SELECT id, object_key FROM drive_bin WHERE deleted_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${BIN_DAYS} DAY) LIMIT 200`);
  await destroy(rows);
  await db().query("DELETE FROM drive_notes WHERE body = '' AND (title = '' OR is_first = 1) AND updated_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 DAY)");
  await db().query('DELETE FROM drive_claude_log WHERE created_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 90 DAY)');
}

/** An open task whose title shares a word with the file's name: "menu for spring.pdf" and "New menu page". */
export function likelyTask(drive: Drive, projectId: number, original: string): DriveTask | null {
  const words = new Set(slug(original, 80).split('-').filter(word => word.length > 3));
  return drive.tasks.find(task => task.projectId === projectId && !task.done && slug(task.title, 80).split('-').some(word => words.has(word))) ?? null;
}
