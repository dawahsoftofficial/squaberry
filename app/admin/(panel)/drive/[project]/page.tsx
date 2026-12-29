import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AddFilesButton, ClaudeButton, DropArea, DropLink, FileList, FolderButton, Group, NewNoteButton, NoteList, SearchArea, type ClaudeView } from '../DriveParts';
import { DriveHere } from '../DriveShell';
import AdminIcon from '../../AdminIcon';
import { requireAdmin } from '@/lib/auth';
import { loadDrive, viewerFor, type Drive } from '@/lib/drive';
import { joinName, placeHref, slug, type Place } from '@/lib/drive-rules';

export const metadata: Metadata = { title: 'Drive' };

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ task?: string; folder?: string }> };

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What Claude gets of this project: how much of it, and the folder tree as it's shown to it. */
function claudeView(drive: Drive, projectName: string): ClaudeView {
  const files = drive.files.filter(file => !file.hidden && !file.locked);
  const notes = drive.notes.filter(note => !note.locked);
  const inside = (folder: Place, depth: number) => [
    ...notes.filter(note => note.folder === folder).map(note => ({ name: note.title || 'Untitled note', depth, folder: false })),
    ...files.filter(file => file.folder === folder).map(file => ({ name: joinName(file.name), depth, folder: false })),
  ];
  const places = [...drive.tasks.map(task => ({ place: `t${task.id}`, name: task.title })), ...drive.folders.map(folder => ({ place: `f${folder.id}`, name: folder.name }))]
    .filter(item => [...files, ...notes].some(entry => entry.folder === item.place));
  return {
    seen: files.length + notes.length,
    all: drive.files.length + drive.notes.length,
    tree: [{ name: slug(projectName, 24), depth: 0, folder: true }, ...inside('', 1), ...places.flatMap(item => [{ name: slug(item.name, 40), depth: 1, folder: true }, ...inside(item.place, 2)])],
  };
}

export default async function DriveProjectPage({ params, searchParams }: Props) {
  const viewer = viewerFor(await requireAdmin('drive'));
  const id = Number((await params).project);
  const wanted = await searchParams;
  if (!Number.isInteger(id) || id < 1) notFound();
  const drive = await loadDrive(viewer, id);
  const project = drive.projects[0];
  if (!project) notFound();

  const asked = Number(wanted.task ?? wanted.folder);
  const task = wanted.task ? drive.tasks.find(item => item.id === asked) : undefined;
  const folder = wanted.folder ? drive.folders.find(item => item.id === asked) : undefined;
  if ((wanted.task || wanted.folder) && !task && !folder) redirect(`/admin/drive/${id}`);
  if (task?.parentId) redirect(placeHref(id, `t${task.parentId}`)); // a child task's files are in its card's folder

  const place: Place = task ? `t${task.id}` : folder ? `f${folder.id}` : '';
  const files = drive.files.filter(file => file.folder === place);
  const notes = drive.notes.filter(note => note.folder === place);
  const { tasks, folders } = drive;
  const here = { projectId: id, place, colour: project.colour, tasks, folders };
  const swatch = { '--swatch': project.colour } as React.CSSProperties;
  const buttons = <><NewNoteButton projectId={id} place={place} />{!place && <FolderButton projectId={id} canLock={viewer.locked} />}{folder && <FolderButton projectId={id} folder={{ ...folder, items: files.length + notes.length }} canLock={viewer.locked} />}<AddFilesButton /></>;
  const filesGroup = <Group title="Files" sub={place ? undefined : 'for the whole project'}>{files.length > 0 && <FileList files={files} tasks={tasks} folders={folders} />}<DropArea /></Group>;

  if (place) {
    return (
      <>
        <DriveHere here={here} />
        <div className="admin-head">
          <div>
            <p className="dv-crumb"><Link href="/admin/drive">Drive</Link><AdminIcon name="right" /><Link href={`/admin/drive/${id}`}>{project.name}</Link><AdminIcon name="right" /><span>{task?.title ?? folder?.name}</span></p>
            <div className="dv-title" style={swatch}><AdminIcon name={folder?.locked ? 'folderLock' : 'folder'} /><h1>{task?.title ?? folder?.name}</h1></div>
            {folder?.locked && <p className="dv-lead">Only Administrators, HR and Finance can open this folder. Claude never can.</p>}
          </div>
          <div className="dv-actions">{task && <Link className="admin-button is-small dv-btn" href={`/admin/tasks?project=${id}&task=${task.id}`}><AdminIcon name="tasks" /> Open the task</Link>}{buttons}</div>
        </div>
        <SearchArea projectId={id} where={`in ${project.name}`} side={<ClaudeButton view={claudeView(drive, project.name)} />} tasks={tasks} folders={folders}>
          <div className="dv-stack">
            {notes.length > 0 && <Group title="Notes"><NoteList notes={notes} /></Group>}
            {filesGroup}
          </div>
        </SearchArea>
      </>
    );
  }

  const holds = (where: Place) => ({ files: drive.files.filter(file => file.folder === where).length, notes: drive.notes.filter(note => note.folder === where).length });
  const inUse = tasks.filter(item => !item.parentId).map(item => ({ item, ...holds(`t${item.id}`) })).filter(item => item.files + item.notes > 0);
  const rows = [
    ...inUse.filter(({ item }) => !item.done).map(({ item, ...held }) => ({ place: `t${item.id}`, name: item.title, chip: item.column, done: false, locked: false, ...held })),
    ...folders.map(item => ({ place: `f${item.id}`, name: item.name, chip: item.locked ? 'Locked' : '', done: false, locked: item.locked, ...holds(`f${item.id}`) })),
    ...inUse.filter(({ item }) => item.done).map(({ item, ...held }) => ({ place: `t${item.id}`, name: item.title, chip: item.column, done: true, locked: false, ...held })),
  ];
  return (
    <>
      <DriveHere here={here} />
      <div className="admin-head">
        <div>
          <p className="dv-crumb"><Link href="/admin/drive">Drive</Link><AdminIcon name="right" /><span>{project.name}</span></p>
          <div className="dv-title" style={swatch}><i /><h1>{project.name}</h1></div>
        </div>
        <div className="dv-actions">{buttons}</div>
      </div>
      <SearchArea projectId={id} where={`in ${project.name}`} side={<ClaudeButton view={claudeView(drive, project.name)} />} tasks={tasks} folders={folders}>
        <div className="dv-cols">
          <Group title="Notes" className="dv-notes">
            {!notes.some(note => note.first) && (
              <NewNoteButton projectId={id} place="" first className="dv-note dv-start"><strong><span>Start here</span><span className="dv-chip is-first">Claude reads this first</span></strong><span>What should anyone new to {project.name} know? Write it here.</span></NewNoteButton>
            )}
            {notes.length > 0 && <NoteList notes={notes} />}
          </Group>
          <div className="dv-stack">
            <Group title="Folders" sub="one for each task with files">
              {rows.length ? (
                <ul className="dv-rows">
                  {rows.map(row => (
                    <li key={row.place}>
                      <DropLink className="dv-folder" href={placeHref(id, row.place)} here={{ ...here, place: row.place }}>
                        <AdminIcon name={row.locked ? 'folderLock' : row.done ? 'folderCheck' : 'folder'} />
                        <span><strong>{row.name}</strong><small>{[row.files && count(row.files, 'file'), row.notes && count(row.notes, 'note')].filter(Boolean).join(', ') || 'Empty'}</small></span>
                        {row.chip && <span className={`dv-chip${row.done ? ' is-done' : ''}`}>{row.chip}</span>}
                      </DropLink>
                    </li>
                  ))}
                </ul>
              ) : <p className="dv-empty">A task gets its folder when its first file or note is added.</p>}
            </Group>
            {filesGroup}
          </div>
        </div>
      </SearchArea>
    </>
  );
}
