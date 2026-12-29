import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import NoteEditor from './NoteEditor';
import AdminIcon from '../../../AdminIcon';
import { requireAdmin } from '@/lib/auth';
import { getNote, loadDrive, viewerFor } from '@/lib/drive';

export const metadata: Metadata = { title: 'Note' };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = viewerFor(await requireAdmin('drive'));
  const id = Number((await params).id);
  const note = Number.isInteger(id) && id > 0 ? await getNote(id, viewer) : null;
  if (!note) notFound();
  const { projects, tasks, folders } = await loadDrive(viewer, note.projectId);
  const task = note.place[0] === 't' ? tasks.find(item => `t${item.id}` === note.place) : undefined;
  const folder = note.place[0] === 'f' ? folders.find(item => `f${item.id}` === note.place) : undefined;
  const placeLink = task ? `?task=${task.parentId ?? task.id}` : folder ? `?folder=${folder.id}` : '';
  return (
    <>
      <div className="admin-head dv-note-head">
        <p className="dv-crumb">
          <Link href="/admin/drive">Drive</Link><AdminIcon name="right" />
          <Link href={`/admin/drive/${note.projectId}`}>{projects[0]?.name}</Link><AdminIcon name="right" />
          {placeLink && <><Link href={`/admin/drive/${note.projectId}${placeLink}`}>{task?.title ?? folder?.name}</Link><AdminIcon name="right" /></>}
          <span>Note</span>
        </p>
      </div>
      <NoteEditor key={note.id} note={note} tasks={tasks} folders={folders} back={`/admin/drive/${note.projectId}${placeLink}`} />
    </>
  );
}
