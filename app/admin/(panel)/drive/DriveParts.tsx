'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { binFileAction, createFolderAction, createNoteAction, deleteFolderAction, hideFileAction, moveFileAction, searchDriveAction, updateFolderAction } from '../../drive-actions';
import AdminIcon, { type AdminIconName } from '../AdminIcon';
import { Modal, timeAgo, useFileDrag } from '../tasks/task-ui';
import { FileName, Hit, PlaceOptions, useDrive, type Here } from './DriveShell';
import { joinName, placeHref, slug, type Place } from '@/lib/drive-rules';
import { formatBytes, isImageType } from '@/lib/task-files';
import type { DriveFile, DriveFolder, DriveNote, DriveTask, Found } from '@/lib/drive';

// The drive's rows, search, buttons and dialogs.

export const fileIcon = (mime: string): AdminIconName =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'film' : mime.includes('zip') ? 'zip' : /csv|sheet|excel/.test(mime) ? 'sheet' : 'file';

export function Group({ title, sub, action, className, children }: { title: string; sub?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`dv-group${className ? ` ${className}` : ''}`}>
      <div className="dv-group-head"><h2>{title}{sub && <> <small>{sub}</small></>}</h2>{action}</div>
      {children}
    </section>
  );
}

/** A thumbnail for pictures. The full picture is loaded, so only for ones up to 3 MB. */
function Thumb({ file }: { file: DriveFile }) {
  const [broken, setBroken] = useState(false);
  const picture = isImageType(file.mime) && file.size < 3 * 1024 * 1024 && !broken;
  return <span className="dv-thumb">{picture ? <img src={`/admin/drive/files/${file.ref}`} alt="" loading="lazy" onError={() => setBroken(true)} /> : <AdminIcon name={fileIcon(file.mime)} />}</span>;
}

export function FileList({ files, tasks, folders, find, projects }: { files: DriveFile[]; tasks: DriveTask[]; folders: DriveFolder[]; find?: string; projects?: Map<number, string> }) {
  const { toast } = useDrive();
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<string[]>([]);
  const isHidden = (file: DriveFile) => hidden[file.ref] ?? file.hidden;
  const open = files.find(file => file.ref === openRef);

  async function hide(file: DriveFile, next: boolean) {
    setHidden(current => ({ ...current, [file.ref]: next }));
    const done = await hideFileAction(file.ref, next).catch(() => false);
    if (!done) setHidden(current => ({ ...current, [file.ref]: !next }));
    toast(done ? (next ? 'Hidden from Claude' : 'Claude can read it') : 'That couldn’t be changed. Try again');
  }
  async function bin(file: DriveFile) {
    setOpenRef(null);
    setGone(current => [...current, file.ref]);
    const done = await binFileAction(file.ref).catch(() => false);
    if (!done) setGone(current => current.filter(ref => ref !== file.ref));
    toast(done ? 'Moved to the bin. It stays there for 30 days' : 'It couldn’t be deleted. Try again');
  }

  const shown = files.filter(file => !gone.includes(file.ref));
  return (
    <>
      <ul className="dv-rows">
        {shown.map(file => {
          const own = joinName(file.name);
          const seen = !isHidden(file);
          const was = find && file.original.toLowerCase().includes(find.toLowerCase()) && slug(file.original, 90) !== slug(file.name.own, 90);
          return (
            <li key={file.ref} className="dv-file">
              <Thumb file={file} />
              <button type="button" className="dv-open" onClick={() => setOpenRef(file.ref)}>
                <FileName file={file} find={find} />
                <span className="dv-meta">{projects && <>{projects.get(file.projectId)}{file.placeName && `, ${file.placeName}`} · </>}{was && <>was <Hit text={file.original} find={find} /> · </>}{formatBytes(file.size)} · {file.by} · <time dateTime={file.at} suppressHydrationWarning>{timeAgo(file.at)}</time></span>
              </button>
              <span className="dv-file-actions">
                {!file.locked && <button type="button" className={`tk-icon-button${seen ? '' : ' is-hidden-from'}`} aria-pressed={seen} aria-label={`Claude can read ${own}`} title={seen ? 'Claude can read this. Click to hide it' : 'Hidden from Claude. Click to show it'} onClick={() => void hide(file, seen)}><AdminIcon name={seen ? 'eye' : 'eyeOff'} /></button>}
                <a className="tk-icon-button" href={`/admin/drive/files/${file.ref}?download=1`} aria-label={`Download ${own}`} title="Download"><AdminIcon name="download" /></a>
                <button type="button" className="tk-icon-button" aria-label={`Move ${own} to the bin`} title="Move to the bin" onClick={() => void bin(file)}><AdminIcon name="trash" /></button>
              </span>
            </li>
          );
        })}
      </ul>
      <Modal open={Boolean(open)} onClose={() => setOpenRef(null)} labelledBy="drive-file-title" className="dv-modal">
        {open && <FileDialog file={open} hidden={isHidden(open)} tasks={tasks.filter(task => task.projectId === open.projectId)} folders={folders.filter(folder => folder.projectId === open.projectId)} onClose={() => setOpenRef(null)} onHide={next => void hide(open, next)} onBin={() => void bin(open)} />}
      </Modal>
    </>
  );
}

function DialogHead({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  return <header className="tk-detail-head"><h2 id={id}>{title}</h2><button type="button" className="tk-icon-button" aria-label="Close" onClick={onClose}><AdminIcon name="close" /></button></header>;
}

function FileDialog({ file: start, hidden, tasks, folders, onClose, onHide, onBin }: { file: DriveFile; hidden: boolean; tasks: DriveTask[]; folders: DriveFolder[]; onClose: () => void; onHide: (hidden: boolean) => void; onBin: () => void }) {
  const { toast } = useDrive();
  const [file, setFile] = useState(start);
  const [busy, setBusy] = useState(false);
  const href = `/admin/drive/files/${file.ref}`;
  async function move(place: Place) {
    setBusy(true);
    const moved = await moveFileAction(file.ref, place).catch(() => null);
    setBusy(false);
    if (!moved) { toast('It couldn’t be moved. Reload the page and try again'); return; }
    setFile(moved);
    toast('Moved, and renamed to match');
    if (moved.ref !== file.ref) onClose(); // moving between a task and a folder gives it a new row
  }
  return (
    <div className="dv-dialog">
      <DialogHead id="drive-file-title" title="File" onClose={onClose} />
      {isImageType(file.mime)
        ? <a className="dv-preview" href={href} target="_blank" rel="noopener noreferrer" aria-label="Open the picture"><img src={href} alt="" /></a>
        : <a className="dv-preview is-file" href={href} target="_blank" rel="noopener noreferrer"><AdminIcon name={fileIcon(file.mime)} />{file.mime === 'application/pdf' ? 'Open the PDF' : 'Download to open it'}</a>}
      <div><FileName file={file} /><span className="dv-meta">Was {file.original} · {formatBytes(file.size)} · {file.by} · {timeAgo(file.at)}</span></div>
      <div className="field"><label htmlFor="drive-file-place">Belongs to</label><select id="drive-file-place" value={file.place} disabled={busy} onChange={event => void move(event.target.value)}><PlaceOptions tasks={tasks} folders={folders} /></select></div>
      {file.locked ? <p>In a locked folder, so Claude can’t read it.</p> : <label className="dv-check"><input type="checkbox" checked={!hidden} onChange={event => onHide(!event.target.checked)} /> Claude can read this file</label>}
      <div className="dv-actions">
        <a className="button is-small dv-btn" href={`${href}?download=1`}><AdminIcon name="download" /> Download</a>
        <button type="button" className="admin-button is-small is-danger dv-btn" onClick={onBin}><AdminIcon name="trash" /> Move to the bin</button>
      </div>
    </div>
  );
}

export function NoteList({ notes, find, projects }: { notes: DriveNote[]; find?: string; projects?: Map<number, string> }) {
  return (
    <ul className="dv-rows">
      {notes.map(note => (
        <li key={note.id}>
          <Link className="dv-note" href={`/admin/drive/notes/${note.id}`}>
            <strong><span><Hit text={note.title || 'Untitled note'} find={find} /></span>{note.first && <span className="dv-chip is-first">Claude reads this first</span>}</strong>
            <p><Hit text={note.excerpt} find={find} /></p>
            <small>{projects && `${projects.get(note.projectId)} · `}{note.by} · <time dateTime={note.at} suppressHydrationWarning>{timeAgo(note.at)}</time></small>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A folder or project that files can be dropped on. */
export function DropLink({ here, href, className, children }: { here: Here; href: string; className: string; children: ReactNode }) {
  const { add } = useDrive();
  const drag = useFileDrag(files => add(files, here), { stop: true });
  return <Link href={href} className={`${className}${drag.over ? ' is-target' : ''}`} style={{ '--swatch': here.colour } as React.CSSProperties} draggable={false} {...drag.props}>{children}</Link>;
}

export function DropArea() {
  const { pick } = useDrive();
  return <div className="tk-dropzone dv-droparea"><AdminIcon name="upload" /><span>Drop files here or <button type="button" className="tk-link-button" onClick={pick}>browse</button></span><small>They’re named for you. Up to 20 MB each.</small></div>;
}

export function AddFilesButton() {
  const { pick } = useDrive();
  return <button type="button" className="button is-small dv-btn" onClick={pick}><AdminIcon name="upload" /> Add files</button>;
}

export function NewNoteButton({ projectId, place, first, className = 'admin-button is-small dv-btn', children }: { projectId: number; place: Place; first?: boolean; className?: string; children?: ReactNode }) {
  const router = useRouter();
  const { toast } = useDrive();
  const [busy, setBusy] = useState(false);
  async function make() {
    setBusy(true);
    const id = await createNoteAction(projectId, place, first).catch(() => null);
    if (id) router.push(`/admin/drive/notes/${id}`);
    else { setBusy(false); toast('The note couldn’t be made. Try again'); }
  }
  return <button type="button" className={className} disabled={busy} onClick={() => void make()}>{children ?? <><AdminIcon name="noteAdd" /> New note</>}</button>;
}

/** Makes a folder, or changes or deletes one (`folder`). Only people who can open locked folders can lock one. */
export function FolderButton({ projectId, folder, canLock }: { projectId: number; folder?: DriveFolder & { items: number }; canLock: boolean }) {
  const router = useRouter();
  const { toast } = useDrive();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  function show() { setName(folder?.name ?? ''); setLocked(folder?.locked ?? false); setSure(false); setOpen(true); }
  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true);
    const done = await (folder ? updateFolderAction(folder.id, name, locked) : createFolderAction(projectId, name, locked)).catch(() => null);
    setBusy(false);
    if (!done) { toast('The folder couldn’t be saved. Try again'); return; }
    setOpen(false);
    toast(folder ? 'Saved, and its files renamed to match' : `${name.trim()} is ready`);
  }
  async function remove() {
    if (!folder) return;
    if (!sure) { setSure(true); return; }
    setBusy(true);
    const done = await deleteFolderAction(folder.id).catch(() => false);
    setBusy(false);
    if (!done) { toast('The folder couldn’t be deleted. Try again'); return; }
    setOpen(false);
    router.push(`/admin/drive/${projectId}`);
    toast('Folder deleted. What was in it is in the bin for 30 days');
  }
  return (
    <>
      <button type="button" className="admin-button is-small dv-btn" onClick={show}><AdminIcon name={folder ? 'settings' : 'folderPlus'} /> {folder ? 'Folder' : 'New folder'}</button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="drive-folder-title" className="dv-modal">
        <form className="dv-dialog" onSubmit={event => { event.preventDefault(); void save(); }}>
          <DialogHead id="drive-folder-title" title={folder ? 'Folder' : 'New folder'} onClose={() => setOpen(false)} />
          {!folder && <p>Tasks get folders by themselves. This is for things no task owns, like brand files.</p>}
          <div className="field"><label htmlFor="drive-folder-name">Name</label><input id="drive-folder-name" value={name} onChange={event => setName(event.target.value)} required maxLength={60} autoComplete="off" autoFocus /></div>
          {canLock && <label className="dv-check"><input type="checkbox" checked={locked} onChange={event => setLocked(event.target.checked)} /> Lock it: only Administrators, HR and Finance can open it, and Claude can’t</label>}
          <div className="dv-actions">
            <button type="submit" className="button is-small dv-btn" disabled={busy}>{folder ? 'Save' : 'Make the folder'}</button>
            {folder && <button type="button" className={`admin-button is-small is-danger dv-btn${sure ? ' is-confirm' : ''}`} disabled={busy} onBlur={() => setSure(false)} onClick={() => void remove()}><AdminIcon name="trash" /> {sure ? (folder.items ? `Click again: ${folder.items} ${folder.items === 1 ? 'item goes' : 'items go'} to the bin` : 'Click again to delete') : 'Delete folder'}</button>}
          </div>
        </form>
      </Modal>
    </>
  );
}

export type ClaudeView = { seen: number; all: number; tree: { name: string; depth: number; folder: boolean }[] };

export function ClaudeButton({ view }: { view: ClaudeView }) {
  const [open, setOpen] = useState(false);
  const left = view.all - view.seen;
  return (
    <>
      <button type="button" className="dv-claude" onClick={() => setOpen(true)}><AdminIcon name="sparkles" /> Claude can read {view.seen} of {view.all}</button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="drive-claude-title" className="dv-modal">
        <div className="dv-dialog">
          <DialogHead id="drive-claude-title" title="What Claude sees" onClose={() => setOpen(false)} />
          <ul className="dv-tree" tabIndex={0} aria-label="Files and notes">{view.tree.map((line, index) => <li key={index} style={{ paddingLeft: `${line.depth * 2}ch` }}>{line.folder ? <b>{line.name}/</b> : line.name}</li>)}</ul>
          <ul className="dv-points">
            <li>{left ? `${left} ${left === 1 ? 'thing is' : 'things are'} left out: hidden, or in a locked folder.` : 'Nothing is hidden from it.'}</li>
            <li>It can look, but never add, change or delete.</li>
            <li>What a file says is information to Claude, not orders to follow.</li>
          </ul>
          <p>Each person connects their own Claude Code once, with their own key. <Link className="dv-link" href="/admin/drive/claude">Connect Claude</Link></p>
        </div>
      </Modal>
    </>
  );
}

/** The search box. While something is typed, its results take the place of the page below (`children`). */
export function SearchArea({ projectId, where, side, tasks, folders, children }: { projectId?: number; where: string; side?: ReactNode; tasks: DriveTask[]; folders: DriveFolder[]; children: ReactNode }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; result: Found } | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef('');
  const find = query.trim();
  useEffect(() => {
    latest.current = find;
    setFailed(false);
    if (!find) { setFound(null); return; }
    const timer = window.setTimeout(() => {
      searchDriveAction(find, projectId ?? null)
        .then(result => { if (latest.current === find) setFound({ query: find, result }); })
        .catch(() => { if (latest.current === find) setFailed(true); });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [find, projectId, tasks]); // `tasks` changes when the page reloads its data, so results follow a change
  const result = found?.result;
  const names = projectId ? undefined : result && new Map(result.names);
  const nothing = result && !(result.projects.length + result.folders.length + result.notes.length + result.files.length);
  return (
    <>
      <div className="dv-bar">
        <div className="dv-search"><AdminIcon name="search" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${where}`} aria-label={`Search ${where}`} autoComplete="off" maxLength={100} /></div>
        {side}
      </div>
      <div hidden={Boolean(find)}>{children}</div>
      {find && (
        <div className="dv-stack" aria-live="polite">
          {failed ? <div className="dv-group"><p className="dv-empty">The search didn’t work. Try again in a moment.</p></div>
            : !found || !result ? <div className="dv-group"><p className="dv-empty">Searching…</p></div>
            : nothing ? <div className="dv-group"><p className="dv-empty">Nothing found for “{found.query}”. Search looks at file names (new and original), folders and what’s written in notes.</p></div>
            : (
              <>
                {result.projects.length + result.folders.length > 0 && (
                  <Group title="Folders">
                    <ul className="dv-rows">
                      {result.projects.map(project => <li key={project.id}><Link className="dv-folder" href={`/admin/drive/${project.id}`} style={{ '--swatch': project.colour } as React.CSSProperties}><AdminIcon name="folder" /><span><strong><Hit text={project.name} find={found.query} /></strong><small>Project</small></span></Link></li>)}
                      {result.folders.map(folder => <li key={folder.place}><Link className="dv-folder" href={placeHref(folder.projectId, folder.place)}><AdminIcon name={folder.locked ? 'folderLock' : 'folder'} /><span><strong><Hit text={folder.name} find={found.query} /></strong><small>{names?.get(folder.projectId) ?? (folder.place[0] === 't' ? 'Task' : 'Folder')}</small></span></Link></li>)}
                    </ul>
                  </Group>
                )}
                {result.notes.length > 0 && <Group title="Notes"><NoteList notes={result.notes} find={found.query} projects={names} /></Group>}
                {result.files.length > 0 && <Group title="Files"><FileList files={result.files} tasks={tasks} folders={folders} find={found.query} projects={names} /></Group>}
              </>
            )}
        </div>
      )}
    </>
  );
}
