import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { db } from './db';

// People changing their own team login. Tasks, comments and reports record people by name, so a new name
// is written through all of them in one go; otherwise someone's tasks would stay with their old name.

/** Changes a person's name everywhere. False if someone else (or an old record) already has the new one. */
export async function renameTeamUser(id: number, name: string): Promise<boolean> {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [people] = await connection.query<RowDataPacket[]>('SELECT id, name FROM team_users FOR UPDATE');
    const old = people.find(person => person.id === id)?.name as string | undefined;
    const taken = people.some(person => person.id !== id && String(person.name).toLowerCase() === name.toLowerCase());
    // Two logins that share a name can't be told apart in the tasks, so those then stay as they are.
    const shared = people.some(person => person.id !== id && person.name === old);
    if (!old || taken) { await connection.rollback(); return false; }
    await connection.execute('UPDATE team_users SET name = ? WHERE id = ?', [name, id]);
    if (shared) { await connection.commit(); return true; }
    // updated_at is kept, because the reminders read it as "last worked on".
    await connection.execute('UPDATE tasks SET created_by = IF(created_by = ?, ?, created_by), assignee = IF(assignee = ?, ?, assignee), updated_at = updated_at WHERE created_by = ? OR assignee = ?', [old, name, old, name, old, old]);
    await connection.execute('UPDATE task_projects SET owner = ? WHERE owner = ?', [name, old]);
    await connection.execute('UPDATE task_comments SET author = ? WHERE author = ?', [name, old]);
    await connection.execute('UPDATE task_attachments SET uploaded_by = ? WHERE uploaded_by = ?', [name, old]);
    await connection.execute('UPDATE drive_folders SET created_by = ? WHERE created_by = ?', [name, old]);
    await connection.execute('UPDATE drive_files SET uploaded_by = ? WHERE uploaded_by = ?', [name, old]);
    await connection.execute('UPDATE drive_notes SET created_by = IF(created_by = ?, ?, created_by), updated_by = IF(updated_by = ?, ?, updated_by) WHERE created_by = ? OR updated_by = ?', [old, name, old, name, old, old]);
    await connection.execute('UPDATE drive_note_versions SET saved_by = ? WHERE saved_by = ?', [name, old]);
    await connection.execute('UPDATE drive_bin SET made_by = IF(made_by = ?, ?, made_by), deleted_by = IF(deleted_by = ?, ?, deleted_by) WHERE made_by = ? OR deleted_by = ?', [old, name, old, name, old, old]);
    await connection.execute('UPDATE task_signoffs SET author = ? WHERE author = ?', [name, old]);
    await connection.execute('UPDATE api_keys SET created_by = ? WHERE created_by = ?', [name, old]);
    await connection.execute('UPDATE connected_products SET created_by = ? WHERE created_by = ?', [name, old]);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** False if another login already uses that email. */
export async function changeTeamUserEmail(id: number, email: string): Promise<boolean> {
  try {
    const [result] = await db().execute<ResultSetHeader>('UPDATE team_users SET email = ? WHERE id = ?', [email, id]);
    return result.affectedRows === 1;
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return false;
    throw error;
  }
}
