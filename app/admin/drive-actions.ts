'use server';

import { revalidatePath } from 'next/cache';
import { actorName, hasFullAccess, requireAdmin } from '@/lib/auth';
import {
  binFile,
  binNote,
  createFolder,
  createNote,
  deleteFolder,
  emptyBin,
  hideFromClaude,
  listNoteVersions,
  getDriveFile,
  moveDriveFile,
  moveNote,
  restoreFromBin,
  saveNote,
  searchDrive,
  updateFolder,
  viewerFor,
  type DriveFile,
  type Found,
  type NoteVersion,
} from '@/lib/drive';
import { keyOwner, newDriveKey, removeDriveKey } from '@/lib/drive-keys';
import { isPlace, noteProblem } from '@/lib/drive-rules';

// Drive actions. Every one checks access to the drive itself, and lib/drive.ts checks locked folders.

const text = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

async function enter() {
  const access = await requireAdmin('drive');
  return { access, viewer: viewerFor(access), me: await actorName(access) };
}

// The task popup lists the same files, so its page is refreshed too.
function refresh() {
  revalidatePath('/admin/drive', 'layout');
  revalidatePath('/admin/tasks');
}

export async function searchDriveAction(query: string, projectId: number | null): Promise<Found> {
  const { viewer } = await enter();
  return searchDrive(text(query, 100), viewer, isId(projectId) ? projectId : undefined);
}

/** Moves a file, which also renames it. Returns it as it is now, or null if that couldn't be done. */
export async function moveFileAction(ref: string, place: string): Promise<DriveFile | null> {
  const { viewer } = await enter();
  if (!isPlace(place)) return null;
  const moved = await moveDriveFile(String(ref), place, viewer);
  refresh();
  const found = moved ? await getDriveFile(moved, viewer) : null;
  if (!found) return null;
  const { key: _key, ...file } = found; // where it's stored stays on the server
  return file;
}

export async function hideFileAction(ref: string, hidden: boolean): Promise<boolean> {
  const { viewer } = await enter();
  const done = await hideFromClaude(String(ref), hidden === true, viewer);
  refresh();
  return done;
}

export async function binFileAction(ref: string): Promise<boolean> {
  const { viewer, me } = await enter();
  const done = await binFile(String(ref), viewer, me);
  refresh();
  return done;
}

export async function restoreAction(id: number): Promise<{ where: string; moved: boolean } | null> {
  const { viewer, me } = await enter();
  if (!isId(id)) return null;
  const back = await restoreFromBin(id, viewer, me);
  refresh();
  return back && { where: back.where, moved: back.moved };
}

export async function emptyBinAction(): Promise<void> {
  await requireAdmin(); // the site admin and Administrators only
  await emptyBin();
  refresh();
}

// --- Folders -------------------------------------------------------------------------------------

export async function createFolderAction(projectId: number, name: string, locked: boolean): Promise<number | null> {
  const { viewer, me } = await enter();
  const clean = text(name, 60);
  if (!isId(projectId) || !clean) return null;
  const id = await createFolder(projectId, clean, viewer.locked && locked === true, me);
  refresh();
  return id;
}

export async function updateFolderAction(id: number, name: string, locked: boolean): Promise<boolean> {
  const { viewer } = await enter();
  const clean = text(name, 60);
  if (!isId(id) || !clean) return false;
  const done = await updateFolder(id, clean, locked === true, viewer);
  refresh();
  return done;
}

export async function deleteFolderAction(id: number): Promise<boolean> {
  const { viewer, me } = await enter();
  const done = isId(id) && await deleteFolder(id, viewer, me);
  refresh();
  return done;
}

// --- Notes ---------------------------------------------------------------------------------------

type NoteInput = { title: string; body: string };
type Saved = { version: number } | { problem: string } | { conflict: { title: string; body: string; version: number; by: string } } | null;

const noteOf = (input: NoteInput) => ({ title: text(input?.title, 120), body: String(input?.body ?? '').replace(/\r\n/g, '\n').trim() });

/** Makes an empty note and returns its id. Notes nobody writes in aren't listed, and are cleared after a day. */
export async function createNoteAction(projectId: number, place: string, first = false): Promise<number | null> {
  const { viewer, me } = await enter();
  if (!isId(projectId) || !isPlace(place)) return null;
  return createNote({ projectId, place, first: first === true, by: me }, viewer);
}

/** `keep` makes sure what's there now goes to the earlier versions, for when a whole text is replaced. */
export async function saveNoteAction(id: number, version: number, input: NoteInput, keep = false): Promise<Saved> {
  const { viewer, me } = await enter();
  if (!isId(id) || !isId(version)) return null;
  const note = noteOf(input);
  const problem = noteProblem(note);
  if (problem) return { problem };
  const saved = await saveNote(id, { ...note, version, by: me, keep: keep === true }, viewer);
  refresh();
  if (!saved) return null;
  return 'conflict' in saved ? { conflict: { title: saved.conflict.title, body: saved.conflict.body, version: saved.conflict.version, by: saved.conflict.by } } : { version: saved.version };
}

export async function moveNoteAction(id: number, place: string): Promise<boolean> {
  const { viewer } = await enter();
  const done = isId(id) && isPlace(place) && await moveNote(id, place, viewer);
  refresh();
  return done;
}

export async function binNoteAction(id: number): Promise<boolean> {
  const { viewer, me } = await enter();
  const done = isId(id) && await binNote(id, viewer, me);
  refresh();
  return done;
}

export async function noteVersionsAction(id: number): Promise<NoteVersion[]> {
  const { viewer } = await enter();
  return isId(id) ? listNoteVersions(id, viewer) : [];
}

// --- Claude's key ----------------------------------------------------------------------------------

/** Makes the signed-in person's key. It's returned once and can't be shown again. */
export async function newKeyAction(): Promise<string> {
  const { access } = await enter();
  const key = await newDriveKey(keyOwner(access));
  revalidatePath('/admin/drive/claude');
  return key;
}

/** Removes a key: your own, or anyone's for the site admin and Administrators. */
export async function removeKeyAction(userId: number): Promise<void> {
  const { access } = await enter();
  if (!Number.isInteger(userId) || (userId !== keyOwner(access) && !hasFullAccess(access))) return;
  await removeDriveKey(userId);
  revalidatePath('/admin/drive/claude');
}
