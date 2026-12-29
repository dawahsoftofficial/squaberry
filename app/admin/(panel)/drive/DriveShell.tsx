'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { moveFileAction } from '../../drive-actions';
import AdminIcon from '../AdminIcon';
import { namedFile } from '../tasks/task-ui';
import { joinName, refusal, type Place } from '@/lib/drive-rules';
import type { DriveFile, DriveFolder, DriveTask } from '@/lib/drive';

// Around every drive page: takes files dropped or pasted anywhere, uploads them, and shows each one
// getting its name and place in a small tray that stays while you move between pages.

/** What the current page is about: where dropped files go, and the places they could be moved to. */
export type Here = { projectId: number; place: Place; colour: string; tasks: DriveTask[]; folders: DriveFolder[] };

type Item = {
  key: number;
  name: string;
  here: Here;
  progress?: number;
  problem?: string;
  same?: { name: string; where: string };
  file?: DriveFile;
  suggest?: { place: Place; title: string } | null;
  busy?: boolean;
};

type Shell = { setHere: (here: Here | null) => void; add: (files: File[], here?: Here) => void; pick: () => void; toast: (text: string) => void; dragging: boolean };
const ShellContext = createContext<Shell | null>(null);
export function useDrive(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useDrive needs DriveShell');
  return shell;
}

type Reply = { file?: DriveFile; suggest?: Item['suggest']; same?: Item['same']; error?: string };

function send(here: Here, file: File, onProgress: (share: number) => void): Promise<Reply> {
  return new Promise(resolve => {
    const body = new FormData();
    body.set('project', String(here.projectId));
    body.set('place', here.place);
    body.set('file', file);
    const request = new XMLHttpRequest();
    request.open('POST', '/admin/drive/upload');
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
      let reply: Reply = {};
      try { reply = JSON.parse(request.responseText); } catch { /* not JSON */ }
      resolve(reply.file || reply.same || reply.error ? reply : { error: request.status === 413 ? 'Files can be up to 20 MB.' : 'The upload failed. Try again.' });
    };
    request.onerror = () => resolve({ error: 'The upload failed. Check your connection and try again.' });
    request.send(body);
  });
}

export function PlaceOptions({ tasks, folders }: { tasks: DriveTask[]; folders: DriveFolder[] }) {
  const cards = tasks.filter(task => !task.parentId);
  return (
    <>
      <option value="">The whole project</option>
      {cards.length > 0 && <optgroup label="Tasks">{cards.flatMap(card => [card, ...tasks.filter(task => task.parentId === card.id)]).map(task => <option key={task.id} value={`t${task.id}`}>{task.parentId ? '– ' : ''}{task.title}</option>)}</optgroup>}
      {folders.length > 0 && <optgroup label="Folders">{folders.map(folder => <option key={folder.id} value={`f${folder.id}`}>{folder.name}</option>)}</optgroup>}
    </>
  );
}

let nextKey = 1;

export default function DriveShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [here, setHere] = useState<Here | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  const hereRef = useRef(here);
  hereRef.current = here;

  const toast = useCallback((text: string) => {
    setMessage(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(''), 3200);
  }, []);

  const change = useCallback((key: number, fields: Partial<Item>) => setItems(current => current.map(item => (item.key === key ? { ...item, ...fields } : item))), []);

  const add = useCallback((files: File[], to?: Here) => {
    const target = to ?? hereRef.current;
    if (!files.length) return;
    if (!target) { toast('Open a project first, or drop the file on one'); return; }
    void (async () => {
      let added = false;
      const queue = files.map(raw => ({ file: namedFile(raw), key: nextKey++ }));
      setItems(current => [...queue.map(({ file, key }): Item => ({ key, name: file.name, here: target, progress: 0, problem: refusal(file.name, file.size) ?? undefined })).reverse(), ...current]);
      for (const { file, key } of queue) {
        if (refusal(file.name, file.size)) continue;
        const reply = await send(target, file, progress => change(key, { progress }));
        change(key, { progress: undefined, file: reply.file, suggest: reply.suggest, same: reply.same, problem: reply.error });
        if (reply.file) added = true;
      }
      if (added) router.refresh();
    })();
  }, [change, router, toast]);

  async function move(item: Item, place: Place) {
    if (!item.file || item.busy) return;
    change(item.key, { busy: true });
    const file = await moveFileAction(item.file.ref, place).catch(() => null);
    change(item.key, file ? { file, suggest: null, busy: false } : { busy: false });
    if (!file) toast('It couldn’t be moved. Reload the page and try again');
  }

  // Files can be dropped or pasted anywhere on a drive page. Project cards and folders are drop places of
  // their own and stop the event before it gets here.
  useEffect(() => {
    const hasFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'));
    const over = (event: DragEvent) => { if (hasFiles(event)) { event.preventDefault(); setDragging(true); } };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setDragging(false); };
    const clear = () => setDragging(false);
    const drop = (event: DragEvent) => { if (!event.dataTransfer?.files.length) return; event.preventDefault(); add([...event.dataTransfer.files]); };
    const paste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length || !hereRef.current) return;
      event.preventDefault();
      add(files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', clear, true);
    window.addEventListener('dragend', clear, true);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', clear, true);
      window.removeEventListener('dragend', clear, true);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [add]);

  const pick = useCallback(() => input.current?.click(), []);
  const shell = useMemo(() => ({ setHere, add, pick, toast, dragging }), [add, pick, toast, dragging]);
  const working = items.some(item => item.progress !== undefined && !item.problem);

  return (
    <ShellContext.Provider value={shell}>
      <div className={dragging ? 'dv dv-dragging' : 'dv'}>{children}</div>
      <input ref={input} type="file" multiple hidden onChange={event => { add([...(event.target.files ?? [])]); event.target.value = ''; }} />
      {items.length > 0 && (
        <section className="dv-tray" aria-label="Files being added">
          <div className="dv-tray-head"><span>{working ? 'Adding to the drive' : 'Added to the drive'}</span><button type="button" className="tk-icon-button" aria-label="Close" onClick={() => setItems(current => current.filter(item => item.progress !== undefined && !item.problem))}><AdminIcon name="close" /></button></div>
          <ul aria-live="polite">{items.slice(0, 8).map((item, index) => <TrayItem key={item.key} item={item} older={index > 0} move={move} />)}</ul>
        </section>
      )}
      <p className={`dv-toast${message ? ' is-on' : ''}`} role="status">{message}</p>
    </ShellContext.Provider>
  );
}

function TrayItem({ item, older, move }: { item: Item; older: boolean; move: (item: Item, place: Place) => void }) {
  const uploading = item.progress !== undefined && !item.problem;
  if (uploading) {
    return <li><p className="dv-was">{item.name}</p><span className="tk-progress" role="progressbar" aria-label={`Uploading ${item.name}`} aria-valuenow={Math.round((item.progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(4, (item.progress ?? 0) * 100)}%` }} /></span></li>;
  }
  if (item.problem) return <li><div className="dv-refused"><AdminIcon name="shield" /><b>{item.name} wasn’t added</b><p>{item.problem}</p></div></li>;
  if (item.same) return <li className="is-older"><AdminIcon name="check" /><span className="dv-was">{item.name} is already in {item.same.where}, as {item.same.name}. Nothing was added twice.</span></li>;
  if (!item.file) return null;
  if (older && !item.suggest) return <li className="is-older"><AdminIcon name="check" /><FileName file={item.file} /></li>;
  const { name, place } = item.file;
  return (
    <li style={{ '--swatch': item.here.colour } as React.CSSProperties}>
      <p className="dv-was">{item.name} is now</p>
      <p className="dv-parts" key={joinName(name)}>
        <span className="is-project"><b>{name.project}</b><small>project</small></span><em>_</em>
        {name.place && <><span className="is-place"><b>{name.place}</b><small>{place[0] === 't' ? 'task' : 'folder'}</small></span><em>_</em></>}
        <span><b>{name.own}</b><small>the file’s own name</small></span>
      </p>
      {item.suggest && (
        <div className="dv-suggest">
          <p>Is it for <b>{item.suggest.title}</b>?</p>
          <button type="button" className="admin-button is-small dv-btn" disabled={item.busy} onClick={() => move(item, item.suggest!.place)}>Yes, put it there</button>
        </div>
      )}
      <label className="dv-into">Belongs to{' '}
        <select className="dv-select" value={place} disabled={item.busy} onChange={event => move(item, event.target.value)}>
          <PlaceOptions tasks={item.here.tasks} folders={item.here.folders} />
        </select>
      </label>
    </li>
  );
}

/** A file's name with the project and task parts quieter than its own. `find` is highlighted. */
export function FileName({ file, find }: { file: Pick<DriveFile, 'name'>; find?: string }) {
  const { project, place, own } = file.name;
  return <span className="dv-name"><i>{project}_<wbr />{place && <>{place}_<wbr /></>}</i><Hit text={own} find={find} /></span>;
}

export function Hit({ text, find }: { text: string; find?: string }) {
  const at = find ? text.toLowerCase().indexOf(find.toLowerCase()) : -1;
  if (at < 0 || !find) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + find.length)}</mark>{text.slice(at + find.length)}</>;
}

/** Tells the shell where files dropped on this page go. */
export function DriveHere({ here }: { here: Here }) {
  const { setHere } = useDrive();
  useEffect(() => { setHere(here); }, [here, setHere]);
  useEffect(() => () => setHere(null), [setHere]);
  return null;
}
