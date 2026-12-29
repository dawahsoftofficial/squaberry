'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { binNoteAction, moveNoteAction, noteVersionsAction, saveNoteAction } from '../../../../drive-actions';
import AdminIcon, { type AdminIconName } from '../../../AdminIcon';
import { AutoTextarea, Modal, timeAgo } from '../../../tasks/task-ui';
import { PlaceOptions, useDrive } from '../../DriveShell';
import { toElements, toMarkdown } from './markdown';
import { noteProblem } from '@/lib/drive-rules';
import type { DriveFolder, DriveTask, FullNote, NoteVersion } from '@/lib/drive';

// The note page: a simple editor that saves as you type. If someone else has saved the note since it was
// opened, nothing is overwritten until you choose whose version to keep.

type Tool = 'heading' | 'bold' | 'list' | 'ticks';
const tools: { name: Tool; label: string; icon: AdminIconName }[] = [
  { name: 'heading', label: 'Heading', icon: 'heading' },
  { name: 'bold', label: 'Bold', icon: 'bold' },
  { name: 'list', label: 'List', icon: 'list' },
  { name: 'ticks', label: 'Tick list', icon: 'ticks' },
];

type State = { kind: 'saved'; at: string } | { kind: 'saving' } | { kind: 'problem'; text: string } | { kind: 'offline' } | { kind: 'conflict'; title: string; body: string; version: number; by: string };

const SAVE_AFTER = 900;

export default function NoteEditor({ note, tasks, folders, back }: { note: FullNote; tasks: DriveTask[]; folders: DriveFolder[]; back: string }) {
  const router = useRouter();
  const { toast } = useDrive();
  const [title, setTitle] = useState(note.title);
  const [state, setState] = useState<State>({ kind: 'saved', at: note.at });
  const [empty, setEmpty] = useState(!note.body);
  const [source, setSource] = useState<string | null>(null);
  const [versions, setVersions] = useState<NoteVersion[] | null>(null);
  const [sure, setSure] = useState(false);
  const text = useRef<HTMLDivElement>(null);
  const titleRef = useRef(note.title);
  const version = useRef(note.version);
  const saved = useRef({ title: note.title, body: note.body });
  const timer = useRef(0);
  const busy = useRef(false);
  const keepOld = useRef(false); // the next save replaces the whole text, so what's there must be kept
  const stopped = useRef(false); // a conflict is waiting for an answer, or the note has been deleted

  const fill = useCallback((markdown: string) => { text.current?.replaceChildren(...toElements(markdown)); setEmpty(!markdown); }, []);

  useEffect(() => {
    fill(note.body);
    document.execCommand('defaultParagraphSeparator', false, 'p');
    if (!note.title && !note.body) document.getElementById('note-title')?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (stopped.current || !text.current) return;
    if (busy.current) { timer.current = window.setTimeout(() => void save(), 300); return; }
    const now = { title: titleRef.current.replace(/\s+/g, ' ').trim(), body: toMarkdown(text.current) };
    if (now.title === saved.current.title && now.body === saved.current.body) { setState({ kind: 'saved', at: new Date().toISOString() }); return; }
    const problem = noteProblem(now);
    if (problem) { setState({ kind: 'problem', text: problem }); return; }
    busy.current = true;
    setState({ kind: 'saving' });
    const reply = await saveNoteAction(note.id, version.current, now, keepOld.current).catch(() => 'offline' as const);
    busy.current = false;
    if (reply === 'offline') { setState({ kind: 'offline' }); timer.current = window.setTimeout(() => void save(), 5000); return; }
    if (!reply) { stopped.current = true; setState({ kind: 'problem', text: 'This note has been deleted. Copy what you need, then look in the bin.' }); return; }
    if ('problem' in reply) { setState({ kind: 'problem', text: reply.problem }); return; }
    if ('conflict' in reply) { stopped.current = true; setState({ kind: 'conflict', ...reply.conflict }); return; }
    keepOld.current = false;
    version.current = reply.version;
    saved.current = now;
    setState({ kind: 'saved', at: new Date().toISOString() });
  }, [note.id]);

  const changed = useCallback(() => {
    const box = text.current;
    if (box) {
      if (!box.firstChild) box.append(...toElements(''));
      setEmpty(!box.textContent?.trim() && !box.querySelector('ul,h2'));
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), SAVE_AFTER);
  }, [save]);

  // Leaving the page saves at once; closing the tab with something unsaved asks first.
  useEffect(() => {
    const unsaved = () => Boolean(text.current) && !stopped.current && (toMarkdown(text.current!) !== saved.current.body || titleRef.current.trim() !== saved.current.title);
    const warn = (event: BeforeUnloadEvent) => { if (unsaved()) { void save(); event.preventDefault(); } };
    const hide = () => { if (document.visibilityState === 'hidden' && unsaved()) void save(); };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hide); };
  }, [save]);
  const latestSave = useRef(save);
  latestSave.current = save;
  useEffect(() => {
    const box = text.current;
    return () => {
      window.clearTimeout(timer.current);
      if (!box || stopped.current) return;
      const now = { title: titleRef.current.replace(/\s+/g, ' ').trim(), body: toMarkdown(box) };
      if (now.title !== saved.current.title || now.body !== saved.current.body) void saveNoteAction(note.id, version.current, now, keepOld.current).catch(() => undefined);
    };
  }, [note.id]);

  function format(tool: Tool) {
    const box = text.current;
    if (!box) return;
    box.focus();
    const selection = window.getSelection();
    if (!selection?.anchorNode || !box.contains(selection.anchorNode)) { selection?.selectAllChildren(box.lastElementChild ?? box); selection?.collapseToEnd(); }
    const inside = (name: string) => {
      let node: Node | null = selection?.anchorNode ?? null;
      while (node && node !== box) { if (node.nodeName === name) return node as HTMLElement; node = node.parentNode; }
      return null;
    };
    if (tool === 'bold') document.execCommand('bold');
    else if (tool === 'heading') { if (!inside('UL')) document.execCommand('formatBlock', false, inside('H2') ? 'p' : 'h2'); } else {
      const kind = tool === 'ticks' ? 'ticks' : '';
      const list = inside('UL');
      if (list && list.className !== kind) list.className = kind;
      else if (list) {
        const lines = [...list.children].map(row => { const line = document.createElement('p'); line.append(...row.childNodes); if (!line.childNodes.length) line.append(document.createElement('br')); return line; });
        list.replaceWith(...lines);
        selection?.selectAllChildren(lines.at(-1)!);
        selection?.collapseToEnd();
      } else {
        let line: Node = selection?.anchorNode ?? box;
        while (line !== box && line.parentNode && line.parentNode !== box) line = line.parentNode;
        if (line === box) line = box.lastChild ?? box.appendChild(document.createElement('p'));
        const row = document.createElement('li');
        const made = document.createElement('ul');
        made.className = kind;
        made.append(row);
        (line as ChildNode).replaceWith(made);
        if (line.nodeType === Node.TEXT_NODE) row.append(line); else row.append(...line.childNodes);
        if (!row.childNodes.length) row.append(document.createElement('br'));
        selection?.selectAllChildren(row);
        selection?.collapseToEnd();
      }
    }
    changed();
  }

  function use(next: { title: string; body: string }) {
    setTitle(next.title);
    titleRef.current = next.title;
    fill(next.body);
  }
  function takeTheirs() {
    if (state.kind !== 'conflict') return;
    use(state);
    version.current = state.version;
    saved.current = { title: state.title, body: state.body };
    stopped.current = false;
    setState({ kind: 'saved', at: new Date().toISOString() });
  }
  function keepMine() {
    if (state.kind !== 'conflict') return;
    version.current = state.version;
    keepOld.current = true;
    saved.current = { title: state.title, body: state.body };
    stopped.current = false;
    void save();
  }
  async function move(place: string) {
    const done = await moveNoteAction(note.id, place).catch(() => false);
    if (!done) toast('It couldn’t be moved. Reload the page and try again');
  }
  async function remove() {
    if (!sure) { setSure(true); return; }
    window.clearTimeout(timer.current);
    await save();
    stopped.current = true;
    const done = await binNoteAction(note.id).catch(() => false);
    if (!done) { stopped.current = false; toast('The note couldn’t be deleted. Try again'); return; }
    router.push(back);
    toast('Moved to the bin. It stays there for 30 days');
  }

  const status = state.kind === 'saved' ? `Saved ${timeAgo(state.at)}` : state.kind === 'saving' ? 'Saving…' : 'Not saved';
  return (
    <>
      <div className="dv-under">
        {note.first ? <span className="dv-chip is-first">Claude reads this first</span> : <label>Belongs to <select className="dv-select" value={note.place} onChange={event => void move(event.target.value)}><PlaceOptions tasks={tasks} folders={folders} /></select></label>}
        <span role="status" suppressHydrationWarning>{status}</span>
      </div>
      {(state.kind === 'problem' || state.kind === 'offline') && <div className="dv-warn dv-refused" role="alert"><AdminIcon name="shield" /><p>{state.kind === 'offline' ? 'Not saved yet: the connection dropped. Trying again by itself.' : state.text}</p></div>}
      {state.kind === 'conflict' && (
        <div className="dv-warn dv-suggest" role="alert">
          <p><b>{state.by}</b> changed this note while you were writing. Which one should stay? If you keep yours, theirs is still in Earlier versions.</p>
          <div className="dv-actions"><button type="button" className="admin-button is-small dv-btn" onClick={keepMine}>Keep mine</button><button type="button" className="admin-button is-small dv-btn" onClick={takeTheirs}>Use theirs</button></div>
        </div>
      )}
      <div className="dv-editor">
        <div className="dv-tools" role="toolbar" aria-label="Formatting">
          {tools.map(tool => <button key={tool.name} type="button" className="tk-icon-button" aria-label={tool.label} title={tool.label} disabled={source !== null} onMouseDown={event => event.preventDefault()} onClick={() => format(tool.name)}><AdminIcon name={tool.icon} /></button>)}
          <button type="button" className="tk-icon-button" aria-label="Earlier versions" title="Earlier versions" onClick={() => { setVersions([]); void noteVersionsAction(note.id).then(setVersions, () => setVersions([])); }}><AdminIcon name="history" /></button>
          <button type="button" className={`tk-icon-button${sure ? ' is-confirm' : ''}`} aria-label={sure ? 'Click again to delete this note' : 'Delete this note'} title={sure ? 'Click again to delete' : 'Delete this note'} onBlur={() => setSure(false)} onClick={() => void remove()}><AdminIcon name="trash" /></button>
          <button type="button" className={`tk-tool${source !== null ? ' is-on' : ''}`} aria-pressed={source !== null} onClick={() => setSource(current => (current === null && text.current ? `# ${title || 'Untitled note'}\n\n${toMarkdown(text.current)}` : null))}><AdminIcon name="sparkles" /> As Claude reads it</button>
        </div>
        <div className="dv-paper">
          <div hidden={source !== null}>
            <AutoTextarea id="note-title" rows={1} placeholder="Give it a name" aria-label="Note name" maxLength={120} value={title} onChange={event => { const next = event.target.value.replace(/\n/g, ' '); setTitle(next); titleRef.current = next; changed(); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); text.current?.focus(); } }} />
            <div
              ref={text}
              className={`dv-text${empty ? ' is-empty' : ''}`}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Note"
              onInput={changed}
              onPaste={event => { if (event.clipboardData.files.length) return; event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); }}
              onClick={event => {
                const row = (event.target as HTMLElement).closest('.ticks li');
                if (row && event.clientX < row.getBoundingClientRect().left + 28) { row.classList.toggle('done'); if (!row.className) row.removeAttribute('class'); changed(); }
              }}
              onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); } }}
            />
          </div>
          {source !== null && <pre className="dv-md" tabIndex={0}>{source}</pre>}
        </div>
      </div>
      <Modal open={versions !== null} onClose={() => setVersions(null)} labelledBy="note-versions-title" className="dv-modal">
        <div className="dv-dialog">
          <header className="tk-detail-head"><h2 id="note-versions-title">Earlier versions</h2><button type="button" className="tk-icon-button" aria-label="Close" onClick={() => setVersions(null)}><AdminIcon name="close" /></button></header>
          {versions?.length ? versions.map(item => (
            <details key={item.id} className="dv-version">
              <summary><span>{item.title || 'Untitled note'}</span><small>{item.by} · {timeAgo(item.at)}</small></summary>
              <pre className="dv-md">{item.body || '(empty)'}</pre>
              <button type="button" className="admin-button is-small dv-btn" onClick={() => { use(item); keepOld.current = true; setVersions(null); changed(); toast('That version is back. What you had is kept too'); }}><AdminIcon name="undo" /> Use this version</button>
            </details>
          )) : <p>None yet. As the note changes, what it said before is kept here.</p>}
        </div>
      </Modal>
    </>
  );
}
