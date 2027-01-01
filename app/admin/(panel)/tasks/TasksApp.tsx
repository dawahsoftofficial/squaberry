'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type DragEvent } from 'react';
import {
  createColumnAction,
  createTaskAction,
  deleteColumnAction,
  reorderColumnsAction,
  deleteProjectAction,
  deleteTaskAction,
  moveTaskAction,
  moveTaskToProjectAction,
  saveProjectAction,
  updateColumnAction,
  updateTaskAction,
} from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import AiManager from './AiManager';
import { onOpenTask } from './ask-manager';
import ImportLink from './ImportLink';
import { ShareProject } from './LinkTools';
import AddTask, { type TaskDraft } from './AddTask';
import type { Child } from './ChildTasks';
import ProjectSidebar, { ColourPicker } from './ProjectSidebar';
import TaskCard from './TaskCard';
import TaskDetail from './TaskDetail';
import { Modal, uploadTaskFile, useMenu, fileProblem, namedFile, usePreventFileNavigation } from './task-ui';
import type { Task, TaskColumn, TaskProject } from '@/lib/tasks';

// The task manager screen: projects on the left, the selected project's board on the right. The board
// keeps its own copy of columns and cards so every change shows at once; the server's copy replaces it
// whenever the page data refreshes and nothing is still saving.

type Props = { projects: TaskProject[]; project: TaskProject | null; initialColumns: TaskColumn[]; initialTasks: Task[]; people: string[]; me: string; openTaskId: number | null; aiReady: boolean; voiceReady: boolean; leads: boolean; team: boolean };
// The person filter lasts while the tab is open, so it carries over from project to project.
const PERSON_KEY = 'sq-tasks-person';
const NOBODY = '';
type DropSpot = { columnId: number; index: number } | null;
type TaskFields = { title?: string; notes?: string | null; assignee?: string | null; start?: string | null; due?: string | null; minutes?: number | null };

/** Moves a card in the local list into `columnId` at `index` (counted without the card itself). */
function moved(tasks: Task[], id: number, columnId: number, index: number): Task[] {
  const card = tasks.find(task => task.id === id);
  if (!card) return tasks;
  const rest = tasks.filter(task => task.id !== id);
  const column = rest.filter(task => task.column_id === columnId);
  const updated = { ...card, column_id: columnId };
  const before = column[index];
  const at = before ? rest.indexOf(before) : column.length ? rest.indexOf(column[column.length - 1]) + 1 : rest.length;
  return [...rest.slice(0, at), updated, ...rest.slice(at)];
}

/** Shows only one person's cards (or the ones nobody has yet). Counts are open tasks in this project. */
function PersonFilter({ tasks, doneIds, people, person, onChange }: { tasks: Task[]; doneIds: Set<number>; people: string[]; person: string | null; onChange: (person: string | null) => void }) {
  const open = tasks.filter(task => !doneIds.has(task.column_id));
  // Everyone on the team, plus anyone who still has cards here after leaving it.
  const names = [...new Set([...people, ...tasks.flatMap(task => task.assignee ?? []), ...(person ? [person] : [])])].sort((a, b) => a.localeCompare(b, 'en'));
  const option = (value: string, label: string, count: number) => <option key={value} value={value}>{label} ({count})</option>;
  return (
    <label className={`tk-person${person === null ? '' : ' is-on'}`}>
      <AdminIcon name="user" />
      <span className="visually-hidden">Show tasks for</span>
      <select value={person === null ? 'all' : `p:${person}`} title="Show tasks for one person" onChange={event => onChange(event.target.value === 'all' ? null : event.target.value.slice(2))}>
        {option('all', 'Everyone', open.length)}
        {names.map(name => option(`p:${name}`, name, open.filter(task => task.assignee === name).length))}
        {option(`p:${NOBODY}`, 'Nobody yet', open.filter(task => !task.assignee).length)}
      </select>
    </label>
  );
}

function ProjectSettings({ project, taskCount }: { project: TaskProject; taskCount: number }) {
  const menu = useMenu<HTMLDivElement>();
  return (
    <div className="tk-menu" ref={menu.ref}>
      <button type="button" className="tk-icon-button tk-icon-lg" aria-label={`${project.name} settings`} title="Project settings" aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}><AdminIcon name="settings" /></button>
      {menu.open && (
        <div className="tk-pop">
          <form action={saveProjectAction} className="tk-form">
            <input type="hidden" name="id" value={project.id} />
            <div className="field">
              <label htmlFor="rename">Project name</label>
              <input id="rename" name="name" required maxLength={80} defaultValue={project.name} />
            </div>
            <ColourPicker current={project.colour} />
            <button type="submit" className="button is-small">Save <span className="arrow" aria-hidden="true">✓</span></button>
          </form>
          <form action={deleteProjectAction} className="tk-form tk-danger">
            <input type="hidden" name="id" value={project.id} />
            <label className="ob-check"><input type="checkbox" name="confirm" value="yes" required /> Delete this project, its {taskCount} {taskCount === 1 ? 'task' : 'tasks'}. Files and notes go to the drive’s bin</label>
            <button type="submit" className="admin-button is-small is-danger">Delete project</button>
          </form>
        </div>
      )}
    </div>
  );
}

function ColumnMenu({ column, columns, onRename, onToggleDone, onDelete, onMove }: { column: TaskColumn; columns: TaskColumn[]; onRename: () => void; onToggleDone: () => void; onDelete: () => void; onMove: (direction: -1 | 1) => void }) {
  const menu = useMenu<HTMLDivElement>();
  const [confirm, setConfirm] = useState(false);
  const target = columns.find(item => item.id !== column.id);
  useEffect(() => { if (!menu.open) setConfirm(false); }, [menu.open]);
  return (
    <div className="tk-menu" ref={menu.ref}>
      <button type="button" className="tk-icon-button" aria-label={`${column.name} column options`} aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}><AdminIcon name="more" /></button>
      {menu.open && (
        <div className="tk-menu-list" role="menu">
          <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onRename(); }}>Rename</button>
          {columns[0]?.id !== column.id && <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onMove(-1); }}>Move left</button>}
          {columns[columns.length - 1]?.id !== column.id && <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onMove(1); }}>Move right</button>}
          <button type="button" role="menuitemcheckbox" aria-checked={Boolean(column.is_done)} onClick={() => { menu.setOpen(false); onToggleDone(); }}>
            Cards here count as done {column.is_done ? <AdminIcon name="check" /> : null}
          </button>
          {target && (confirm ? (
            <div className="tk-menu-confirm">
              <p>Delete “{column.name}”? Its cards move to {target.name}.</p>
              <button type="button" className="admin-button is-small is-danger" onClick={() => { menu.setOpen(false); onDelete(); }}>Delete column</button>
            </div>
          ) : (
            <button type="button" role="menuitem" className="tk-menu-danger" onClick={() => setConfirm(true)}>Delete column…</button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TasksApp({ projects, project, initialColumns, initialTasks, people, me, openTaskId, aiReady, voiceReady, leads, team }: Props) {
  const router = useRouter();
  usePreventFileNavigation();
  const [columns, setColumns] = useState(initialColumns);
  const [tasks, setTasks] = useState(initialTasks);
  const [saving, startTransition] = useTransition();
  const [dragging, setDragging] = useState<number | null>(null);
  const [spot, setSpot] = useState<DropSpot>(null);
  const [detailId, setDetailId] = useState<number | null>(openTaskId);
  const [addOpen, setAddOpen] = useState(false);
  const [draft, setDraft] = useState<TaskDraft>({ columnId: initialColumns[0]?.id ?? 0, title: '', notes: '', assignee: '', due: '', files: [] });
  const [person, setPerson] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [newColumn, setNewColumn] = useState<string | null>(null);
  const [movingColumn, setMovingColumn] = useState<number | null>(null);
  const columnOrderAtStart = useRef<string>('');
  const columnEls = useRef(new Map<number, HTMLElement>());
  const columnLefts = useRef<Map<number, number> | null>(null);
  const lastSwap = useRef<number | null>(null);
  const columnOrder = columns.map(column => column.id).join();

  // Glide columns to their new places (FLIP): note where each sat before a reorder, then after React
  // has moved them, animate each from its old spot to the new one. Skipped under reduced motion.
  useLayoutEffect(() => {
    const before = columnLefts.current;
    columnLefts.current = null;
    if (!before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    columnEls.current.forEach((element, id) => {
      const left = before.get(id);
      if (left === undefined) return;
      const shift = left - element.getBoundingClientRect().left;
      if (Math.abs(shift) < 1) return;
      element.animate([{ transform: `translateX(${shift}px)` }, { transform: 'translateX(0)' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
    });
  }, [columnOrder]);

  function noteColumnPositions() {
    const lefts = new Map<number, number>();
    columnEls.current.forEach((element, id) => lefts.set(id, element.getBoundingClientRect().left));
    columnLefts.current = lefts;
  }
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { setPerson(sessionStorage.getItem(PERSON_KEY)); }, []);
  function choosePerson(next: string | null) {
    setPerson(next);
    if (next === null) sessionStorage.removeItem(PERSON_KEY);
    else sessionStorage.setItem(PERSON_KEY, next);
  }

  useEffect(() => {
    if (saving) return;
    setTasks(initialTasks);
    setColumns(initialColumns);
  }, [initialTasks, initialColumns, saving]);

  // A reminder about a card on this board opens it here; from anywhere else, the link's ?task= does.
  useEffect(() => onOpenTask(id => {
    if (!tasks.some(task => task.id === id)) return false;
    setDetailId(id);
    return true;
  }), [tasks]);
  // Closing the card tidies the address, so a refresh doesn't open it again.
  function closeDetail() {
    setDetailId(null);
    if (project && new URLSearchParams(window.location.search).has('task')) window.history.replaceState(null, '', `/admin/tasks?project=${project.id}`);
  }

  const run = (work: () => Promise<unknown>) => startTransition(async () => { await work(); });
  const detail = tasks.find(task => task.id === detailId) ?? null;
  const doneIds = new Set(columns.filter(column => column.is_done).map(column => column.id));
  // Child tasks sit under their card instead of being cards. Filtered to one person, a card also shows when
  // one of its children is theirs.
  const isTheirs = (task: Task) => person === null || (task.assignee ?? NOBODY) === person;
  const childrenOf = (id: number): Child[] => tasks.filter(task => task.parent_id === id).map(task => ({ ...task, done: doneIds.has(task.column_id) }))
    .sort((a, b) => (a.id < 0 ? 1 : 0) - (b.id < 0 ? 1 : 0) || Math.abs(a.id) - Math.abs(b.id));
  const theirTasks = tasks.filter(isTheirs);
  const cardsWithTheirs = new Set(theirTasks.map(task => task.parent_id ?? task.id));
  const shownTasks = tasks.filter(task => !task.parent_id && cardsWithTheirs.has(task.id));
  const openCount = theirTasks.filter(task => !doneIds.has(task.column_id)).length;

  // --- Cards -------------------------------------------------------------------------------------
  function patch(id: number, changes: Partial<Task>) {
    setTasks(current => current.map(task => (task.id === id ? { ...task, ...changes } : task)));
  }

  function save(id: number, fields: TaskFields) {
    const task = tasks.find(item => item.id === id);
    const due = fields.due === undefined ? task?.due_date ?? null : fields.due, start = fields.start === undefined ? task?.start_date ?? null : fields.start;
    patch(id, {
      ...(fields.title !== undefined ? { title: fields.title } : {}),
      ...(fields.notes !== undefined ? { notes: fields.notes } : {}),
      ...(fields.assignee !== undefined ? { assignee: fields.assignee } : {}),
      ...(fields.minutes !== undefined ? { minutes: fields.minutes, minutes_estimated: 0 } : {}),
      // As the server does it: a task never starts after its due date.
      ...(fields.due !== undefined || fields.start !== undefined ? { due_date: due, start_date: start && due && start > due ? due : start } : {}),
    });
    run(() => updateTaskAction(id, fields));
  }

  function move(id: number, columnId: number, index: number) {
    setTasks(current => moved(current, id, columnId, index));
    run(() => moveTaskAction(id, columnId, index));
    const left = doneIds.has(columnId) ? childrenOf(id).filter(child => !child.done).length : 0;
    if (left) say(`${left} child ${left === 1 ? 'task is' : 'tasks are'} still open on that card.`);
  }

  function say(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(current => (current === message ? null : current)), 5000);
  }

  /** A child starts with its card's person, in the first column that isn't for finished work. */
  function addChild(card: Task, title: string) {
    const column = columns.find(item => !item.is_done && item.id > 0) ?? columns[0];
    if (!column) return;
    const temp: Task = {
      id: -Date.now(), project_id: card.project_id, column_id: column.id, parent_id: card.id, title, notes: null, position: 0,
      assignee: card.assignee, start_date: null, due_date: null, created_by: '', created_at: '', comment_count: 0, attachment_count: 0,
    };
    setTasks(current => [...current, temp]);
    run(async () => {
      const id = await createTaskAction({ columnId: column.id, parentId: card.id, title, assignee: card.assignee ?? '' }).catch(() => null);
      if (id) patch(temp.id, { id });
      else { setTasks(current => current.filter(task => task.id !== temp.id)); say('That child task couldn’t be added. Try again.'); }
    });
  }

  function toggleChild(child: Child) {
    const column = columns.find(item => item.id > 0 && Boolean(item.is_done) !== child.done);
    if (column) move(child.id, column.id, 0);
    else say('This project has no column for finished work.');
  }

  function remove(id: number) {
    closeDetail();
    setTasks(current => current.filter(task => task.id !== id && task.parent_id !== id));
    run(() => deleteTaskAction(id));
  }

  function moveToProject(id: number, target: TaskProject) {
    closeDetail();
    setTasks(current => current.filter(task => task.id !== id && task.parent_id !== id));
    run(async () => {
      const done = await moveTaskToProjectAction(id, target.id).catch(() => false);
      setNotice(done ? `Moved to ${target.name}.` : 'That task couldn’t be moved. Try again.');
      window.setTimeout(() => setNotice(null), 5000);
      router.refresh();
    });
  }

  async function attach(taskId: number, files: File[]) {
    const problems: string[] = [];
    let added = 0;
    for (const raw of files) {
      const file = namedFile(raw);
      const problem = fileProblem(file);
      if (problem) { problems.push(problem); continue; }
      setNotice(`Uploading ${file.name}…`);
      try {
        await uploadTaskFile(taskId, file, () => undefined);
        added += 1;
        setTasks(current => current.map(task => (task.id === taskId ? { ...task, attachment_count: task.attachment_count + 1 } : task)));
      } catch (error) {
        problems.push(`${file.name}: ${error instanceof Error ? error.message : 'upload failed'}`);
      }
    }
    setNotice(problems.length ? problems.join(' ') : added ? `${added} ${added === 1 ? 'file' : 'files'} attached.` : null);
    if (added) router.refresh(); // the upload route can't refresh the board itself
    window.setTimeout(() => setNotice(null), problems.length ? 8000 : 3000);
  }

  function openAdd(columnId: number) {
    // A fresh task starts with the person being filtered, so it doesn't vanish from view once added.
    setDraft(current => (current.title || current.notes || current.files.length ? current : { ...current, columnId, assignee: person && people.includes(person) ? person : '' }));
    setAddOpen(true);
  }

  async function createFromDraft(value: TaskDraft): Promise<number | null> {
    const temp: Task = {
      id: -Date.now(), project_id: project?.id ?? 0, column_id: value.columnId, parent_id: null, title: value.title.trim(), notes: value.notes.trim() || null, position: 0,
      assignee: value.assignee || null, start_date: null, due_date: value.due || null, created_by: '', created_at: '', comment_count: 0, attachment_count: 0,
    };
    setTasks(current => {
      const first = current.findIndex(task => task.column_id === value.columnId);
      return first === -1 ? [...current, temp] : [...current.slice(0, first), temp, ...current.slice(first)];
    });
    const id = await createTaskAction({ columnId: value.columnId, title: value.title, notes: value.notes, assignee: value.assignee, due: value.due });
    if (id) patch(temp.id, { id });
    else setTasks(current => current.filter(task => task.id !== temp.id));
    return id;
  }

  // --- Drag and drop -----------------------------------------------------------------------------
  // --- Column order ------------------------------------------------------------------------------
  function saveColumnOrder(next: TaskColumn[]) {
    if (!project) return;
    const ids = next.filter(column => column.id > 0).map(column => column.id);
    run(() => reorderColumnsAction(project.id, ids));
  }

  function shiftColumn(id: number, direction: -1 | 1) {
    const from = columns.findIndex(column => column.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= columns.length) return;
    const next = [...columns];
    [next[from], next[to]] = [next[to], next[from]];
    noteColumnPositions();
    setColumns(next);
    saveColumnOrder(next);
  }

  /**
   * The moment a dragged column is over another one, it takes that column's place (the others shift
   * along). The column it just swapped with is ignored until the pointer is back over the dragged
   * column, so the two don't flick back and forth while they glide past each other.
   */
  function columnDragOver(event: DragEvent<HTMLElement>, targetId: number) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (movingColumn === null) return;
    if (targetId === movingColumn) { lastSwap.current = null; return; }
    if (lastSwap.current === targetId) return;
    const from = columns.findIndex(column => column.id === movingColumn);
    const to = columns.findIndex(column => column.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...columns];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    lastSwap.current = targetId;
    noteColumnPositions();
    setColumns(next);
  }

  function columnDragEnd() {
    setMovingColumn(null);
    lastSwap.current = null;
    if (columns.map(column => column.id).join() !== columnOrderAtStart.current) saveColumnOrder(columns);
  }

  function onDragOver(event: DragEvent<HTMLElement>, columnId: number) {
    if (movingColumn !== null) { columnDragOver(event, columnId); return; }
    if (dragging === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]:not([data-dragging])')];
    const index = cards.findIndex(card => {
      const box = card.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    const next = { columnId, index: index === -1 ? cards.length : index };
    if (spot?.columnId !== next.columnId || spot.index !== next.index) setSpot(next);
  }

  /** Turns a place among the cards on show into a place among all the column's cards (some may be filtered out). */
  function fullIndex(columnId: number, index: number) {
    const all = tasks.filter(task => task.column_id === columnId && task.id !== dragging);
    const visible = all.filter(task => shownTasks.includes(task));
    if (visible[index]) return all.indexOf(visible[index]);
    return visible.length ? all.indexOf(visible[visible.length - 1]) + 1 : 0;
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    if (movingColumn !== null) { event.preventDefault(); return; }
    if (dragging === null) return;
    event.preventDefault();
    if (spot) move(dragging, spot.columnId, fullIndex(spot.columnId, spot.index));
    setDragging(null);
    setSpot(null);
  }

  // --- Columns -----------------------------------------------------------------------------------
  function renameColumn(id: number, name: string) {
    setRenaming(null);
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return;
    setColumns(current => current.map(column => (column.id === id ? { ...column, name: clean } : column)));
    run(() => updateColumnAction(id, { name: clean }));
  }

  function toggleDone(column: TaskColumn) {
    const isDone = !column.is_done;
    setColumns(current => current.map(item => (item.id === column.id ? { ...item, is_done: isDone ? 1 : 0 } : item)));
    run(() => updateColumnAction(column.id, { isDone }));
  }

  function deleteColumn(column: TaskColumn) {
    const target = columns.find(item => item.id !== column.id);
    if (!target) return;
    setColumns(current => current.filter(item => item.id !== column.id));
    setTasks(current => [...current.filter(task => task.column_id !== column.id), ...current.filter(task => task.column_id === column.id).map(task => ({ ...task, column_id: target.id }))]);
    run(() => deleteColumnAction(column.id));
  }

  function addColumn(name: string) {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    setNewColumn(null);
    if (!clean || !project) return;
    const temp: TaskColumn = { id: -Date.now(), project_id: project.id, name: clean, is_done: 0, legacy_status: null };
    setColumns(current => [...current, temp]);
    run(async () => {
      const created = await createColumnAction(project.id, clean);
      setColumns(current => (created ? current.map(column => (column.id === temp.id ? created : column)) : current.filter(column => column.id !== temp.id)));
    });
  }

  return (
    <div className="tk-app">
      <ProjectSidebar projects={projects} currentId={project?.id ?? null} people={people} />

      <section className="tk-main" aria-label={project ? `${project.name} board` : 'Board'}>
        {project ? (
          <>
            <header className="tk-board-head">
              <div className="tk-board-title">
                <i style={{ background: project.colour }} aria-hidden="true" />
                <h2>{project.name}</h2>
                <span className="tk-quiet">{openCount} open · {theirTasks.length - openCount} done</span>
                <PersonFilter tasks={tasks} doneIds={doneIds} people={people} person={person} onChange={choosePerson} />
              </div>
              <div className="tk-board-actions">
                <button type="button" className="tk-new-task" onClick={() => openAdd(columns[0]?.id ?? 0)} disabled={!columns.length}><AdminIcon name="plus" /> New task</button>
                <Link className="tk-tool" href={`/admin/drive/${project.id}`}><AdminIcon name="drive" /> Files</Link>
                {!project.is_inbox && <ShareProject key={project.id} project={project} onChanged={() => router.refresh()} />}
                {!project.is_inbox && <ImportLink key={`import-${project.id}`} projectId={project.id} name={project.name} />}
                {!project.is_inbox && <ProjectSettings project={project} taskCount={tasks.length} />}
              </div>
            </header>
            {notice && <p className="tk-notice" role="status">{notice}</p>}

            <div className="tk-board" style={{ '--project': project.colour } as React.CSSProperties}>
              {columns.map((column, columnIndex) => {
                const cards = shownTasks.filter(task => task.column_id === column.id);
                const visible = cards.filter(task => task.id !== dragging);
                const left = columns[columnIndex - 1];
                const right = columns[columnIndex + 1];
                return (
                  <section
                    key={column.id}
                    ref={element => { if (element) columnEls.current.set(column.id, element); else columnEls.current.delete(column.id); }}
                    className={`tk-column${column.is_done ? ' is-done' : ''}${spot?.columnId === column.id ? ' is-over' : ''}${movingColumn === column.id ? ' is-moving' : ''}`}
                    aria-label={column.name}
                    onDragOver={event => onDragOver(event, column.id)}
                    onDrop={onDrop}
                  >
                    <header
                      className="tk-column-head"
                      draggable={column.id > 0 && renaming !== column.id}
                      title={column.id > 0 ? 'Drag to move this column' : undefined}
                      onDragStart={event => {
                        if ((event.target as HTMLElement).closest('button, input')) { event.preventDefault(); return; }
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', `column-${column.id}`);
                        columnOrderAtStart.current = columns.map(item => item.id).join();
                        setMovingColumn(column.id);
                      }}
                      onDragEnd={columnDragEnd}
                    >
                      <span className="tk-column-grip" aria-hidden="true"><AdminIcon name="grip" /></span>
                      {renaming === column.id ? (
                        <input
                          className="tk-inline-input tk-column-rename"
                          defaultValue={column.name}
                          maxLength={40}
                          autoFocus
                          aria-label="Column name"
                          onFocus={event => event.currentTarget.select()}
                          onBlur={event => renameColumn(column.id, event.currentTarget.value)}
                          onKeyDown={event => {
                            if (event.key === 'Enter') event.currentTarget.blur();
                            if (event.key === 'Escape') setRenaming(null);
                          }}
                        />
                      ) : (
                        <h3 onDoubleClick={() => column.id > 0 && setRenaming(column.id)}><i aria-hidden="true" />{column.name}</h3>
                      )}
                      <span className="tk-count">{cards.length}</span>
                      {column.id > 0 && (
                        <button type="button" className="tk-icon-button" aria-label={`Add a task to ${column.name}`} title="Add a task" onClick={() => openAdd(column.id)}><AdminIcon name="plus" /></button>
                      )}
                      {column.id > 0 && (
                        <ColumnMenu column={column} columns={columns} onRename={() => setRenaming(column.id)} onToggleDone={() => toggleDone(column)} onDelete={() => deleteColumn(column)} onMove={direction => shiftColumn(column.id, direction)} />
                      )}
                    </header>


                    <ol className="tk-cards">
                      {cards.map(task => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          childTasks={childrenOf(task.id)}
                          projectName={project.name}
                          done={Boolean(column.is_done)}
                          people={people}
                          dragging={task.id === dragging}
                          dropBefore={dragging !== null && spot?.columnId === column.id && spot.index === visible.indexOf(task)}
                          canMoveLeft={Boolean(left)}
                          canMoveRight={Boolean(right)}
                          leftName={left?.name}
                          rightName={right?.name}
                          onDragStart={event => {
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', String(task.id));
                            setDragging(task.id);
                          }}
                          onDragEnd={() => { setDragging(null); setSpot(null); }}
                          onOpen={() => setDetailId(task.id)}
                          onSave={fields => save(task.id, fields)}
                          onMove={direction => { const target = direction < 0 ? left : right; if (target) move(task.id, target.id, 0); }}
                          onFiles={files => void attach(task.id, files)}
                          onDelete={() => remove(task.id)}
                          onAddChild={title => addChild(task, title)}
                          onToggleChild={toggleChild}
                          onOpenTask={setDetailId}
                        />
                      ))}
                      {dragging !== null && spot?.columnId === column.id && spot.index >= visible.length && <li className="tk-drop-end" aria-hidden="true" />}
                      {!cards.length && dragging === null && (
                        <li className="tk-empty-column">
                          <button type="button" className="tk-add-open" onClick={() => openAdd(column.id)} disabled={column.id < 0}><AdminIcon name="plus" /> Add a task</button>
                          <span>{column.is_done ? 'or drop finished cards here' : 'or drop cards here'}</span>
                        </li>
                      )}
                    </ol>
                  </section>
                );
              })}

              <div className={`tk-new-column${newColumn === null ? '' : ' is-open'}`}>
                {newColumn === null ? (
                  <button type="button" className="tk-add-column" onClick={() => setNewColumn('')} aria-label="Add column" title="Add column"><AdminIcon name="plus" /></button>
                ) : (
                  <form onSubmit={event => { event.preventDefault(); addColumn(newColumn); }} className="tk-form">
                    <label className="visually-hidden" htmlFor="new-column">Column name</label>
                    <input id="new-column" className="tk-inline-input" value={newColumn} maxLength={40} autoFocus placeholder="e.g. On hold"
                      onChange={event => setNewColumn(event.target.value)}
                      onKeyDown={event => { if (event.key === 'Escape') setNewColumn(null); }} />
                    <div className="tk-add-actions">
                      <button type="submit" className="button is-small" disabled={!newColumn.trim()}>Add column</button>
                      <button type="button" className="tk-text-button" onClick={() => setNewColumn(null)}>Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="tk-empty">
            <AdminIcon name="tasks" />
            <h2>Start your first project</h2>
            <p>Name it in the sidebar. Each project gets a board with To do, In progress and Done; add your own columns, such as On hold, whenever you need them.</p>
          </div>
        )}
      </section>

      {project && (
        <AiManager
          projects={projects}
          project={project}
          people={people}
          me={me}
          aiReady={aiReady}
          voiceReady={voiceReady}
          leads={leads}
          team={team}
          onOpenTask={setDetailId}
          onAssign={(id, name) => save(id, { assignee: name })}
          onSetDue={(id, due) => save(id, { due })}
        />
      )}

      <Modal open={Boolean(detail)} onClose={closeDetail} labelledBy="detail-title" className="tk-modal-wide">
        {detail && project && (
          <TaskDetail
            key={detail.id}
            task={detail}
            parent={tasks.find(task => task.id === detail.parent_id) ?? null}
            childTasks={childrenOf(detail.id)}
            project={project}
            projects={projects}
            columns={columns.filter(column => column.id > 0)}
            people={people}
            onSave={fields => save(detail.id, fields)}
            onMove={columnId => move(detail.id, columnId, 0)}
            onMoveProject={target => moveToProject(detail.id, target)}
            onDelete={() => remove(detail.id)}
            onCounts={counts => patch(detail.id, counts)}
            onClose={closeDetail}
            onAddChild={title => addChild(detail, title)}
            onToggleChild={toggleChild}
            onOpenTask={setDetailId}
          />
        )}
      </Modal>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} labelledBy="add-task-title">
        <AddTask
          draft={draft}
          setDraft={setDraft}
          columns={columns.filter(column => column.id > 0)}
          people={people}
          onCreate={createFromDraft}
          onUploaded={taskId => setTasks(current => current.map(task => (task.id === taskId ? { ...task, attachment_count: task.attachment_count + 1 } : task)))}
          onDone={() => { setDraft(current => ({ columnId: current.columnId, title: '', notes: '', assignee: '', due: '', files: [] })); router.refresh(); }}
          onClose={() => setAddOpen(false)}
        />
      </Modal>
    </div>
  );
}
