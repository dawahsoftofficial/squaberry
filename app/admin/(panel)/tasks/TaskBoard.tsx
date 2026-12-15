'use client';

import { useEffect, useRef, useState, useTransition, type DragEvent, type FormEvent } from 'react';
import { createTaskAction, deleteTaskAction, moveTaskAction, updateTaskAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import { taskColumns } from '@/lib/task-meta';
import type { Task, TaskStatus } from '@/lib/tasks';

// The board: three columns of cards. Cards are dragged between and within columns (mouse), or moved
// with their arrow buttons (keyboard and touch). Changes show at once and are saved in the background;
// the server's copy replaces the local one whenever the page data refreshes.

type Props = { projectId: number; colour: string; initialTasks: Task[]; people: string[] };
type DropSpot = { status: TaskStatus; index: number } | null;

const order = taskColumns.map(column => column.status);

function todayIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function dueLabel(due: string): { text: string; tone: string } {
  const today = todayIso();
  const tomorrow = new Date(`${today}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (due < today) return { text: 'Overdue', tone: 'is-overdue' };
  if (due === today) return { text: 'Today', tone: 'is-today' };
  if (due === tomorrow.toISOString().slice(0, 10)) return { text: 'Tomorrow', tone: '' };
  return { text: new Date(`${due}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), tone: '' };
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');

/** Moves a card in the local list: out of its place, into `status` at `index` (counted without it). */
function moved(tasks: Task[], id: number, status: TaskStatus, index: number): Task[] {
  const card = tasks.find(task => task.id === id);
  if (!card) return tasks;
  const rest = tasks.filter(task => task.id !== id);
  const column = rest.filter(task => task.status === status);
  const before = column[index];
  const updated = { ...card, status };
  if (before) {
    const at = rest.indexOf(before);
    return [...rest.slice(0, at), updated, ...rest.slice(at)];
  }
  const last = column[column.length - 1];
  const at = last ? rest.indexOf(last) + 1 : rest.length;
  return [...rest.slice(0, at), updated, ...rest.slice(at)];
}

export default function TaskBoard({ projectId, colour, initialTasks, people }: Props) {
  const [tasks, setTasks] = useState(initialTasks);
  const [dragging, setDragging] = useState<number | null>(null);
  const [spot, setSpot] = useState<DropSpot>(null);
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  // Take the server's copy once nothing is still saving, so cards added or moved meanwhile don't flicker.
  useEffect(() => {
    if (!saving) setTasks(initialTasks);
  }, [initialTasks, saving]);
  useEffect(() => {
    setConfirmDelete(false);
    if (editing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);

  function move(id: number, status: TaskStatus, index: number) {
    setTasks(current => moved(current, id, status, index));
    startTransition(() => moveTaskAction(id, status, index));
  }

  // --- Drag and drop -------------------------------------------------------------------------------
  function onDragStart(event: DragEvent<HTMLLIElement>, id: number) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(id));
    setDragging(id);
  }

  function onDragOver(event: DragEvent<HTMLElement>, status: TaskStatus) {
    if (dragging === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]:not([data-dragging])')];
    const index = cards.findIndex(card => {
      const box = card.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    const next = { status, index: index === -1 ? cards.length : index };
    if (spot?.status !== next.status || spot.index !== next.index) setSpot(next);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    if (dragging !== null && spot) move(dragging, spot.status, spot.index);
    setDragging(null);
    setSpot(null);
  }

  function onDragEnd() {
    setDragging(null);
    setSpot(null);
  }

  // --- Adding and editing --------------------------------------------------------------------------
  function addTask(event: FormEvent<HTMLFormElement>, status: TaskStatus) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get('title') ?? '').trim();
    if (!title) return;
    const temp: Task = { id: -Date.now(), project_id: projectId, title, notes: null, status, position: 0, assignee: null, due_date: null, created_by: '', created_at: '' };
    setTasks(current => {
      const first = current.findIndex(task => task.status === status);
      return first === -1 ? [...current, temp] : [...current.slice(0, first), temp, ...current.slice(first)];
    });
    form.reset();
    form.querySelector<HTMLInputElement>('input[name=title]')?.focus();
    startTransition(() => createTaskAction(data));
  }

  function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const data = new FormData(event.currentTarget);
    const status = data.get('status') as TaskStatus;
    const title = String(data.get('title') ?? '').trim() || editing.title;
    const changes: Partial<Task> = {
      title,
      notes: String(data.get('notes') ?? '').trim() || null,
      assignee: String(data.get('assignee') ?? '') || null,
      due_date: String(data.get('due') ?? '') || null,
    };
    setTasks(current => current.map(task => (task.id === editing.id ? { ...task, ...changes } : task)));
    const id = editing.id;
    const statusChanged = status !== editing.status;
    if (statusChanged) setTasks(current => moved(current, id, status, 0));
    setEditing(null);
    startTransition(async () => {
      await updateTaskAction(data);
      if (statusChanged) await moveTaskAction(id, status, 0);
    });
  }

  function removeTask() {
    if (!editing) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    const id = editing.id;
    setTasks(current => current.filter(task => task.id !== id));
    setEditing(null);
    startTransition(() => deleteTaskAction(id));
  }

  return (
    <>
      <div className="tk-board" style={{ '--project': colour } as React.CSSProperties}>
        {taskColumns.map((column, columnIndex) => {
          const cards = tasks.filter(task => task.status === column.status);
          const visible = cards.filter(task => task.id !== dragging);
          return (
            <section
              key={column.status}
              className={`tk-column is-${column.status}${spot?.status === column.status ? ' is-over' : ''}`}
              aria-labelledby={`col-${column.status}`}
              onDragOver={event => onDragOver(event, column.status)}
              onDrop={onDrop}
            >
              <header className="tk-column-head">
                <h2 id={`col-${column.status}`}><i aria-hidden="true" />{column.label}</h2>
                <span className="tk-count">{cards.length}</span>
              </header>

              {adding === column.status ? (
                <form className="tk-add" onSubmit={event => addTask(event, column.status)}>
                  <input type="hidden" name="project" value={projectId} />
                  <input type="hidden" name="status" value={column.status} />
                  <label className="visually-hidden" htmlFor={`new-${column.status}`}>New task in {column.label}</label>
                  <input id={`new-${column.status}`} name="title" maxLength={200} placeholder="What needs doing?" autoFocus autoComplete="off"
                    onKeyDown={event => { if (event.key === 'Escape') setAdding(null); }} />
                  <div className="tk-add-actions">
                    <button type="submit" className="button is-small">Add</button>
                    <button type="button" className="tk-text-button" onClick={() => setAdding(null)}>Done</button>
                  </div>
                </form>
              ) : (
                <button type="button" className="tk-add-open" onClick={() => setAdding(column.status)}>+ Add a task</button>
              )}

              <ol className="tk-cards">
                {cards.map(task => {
                  const visibleIndex = visible.indexOf(task);
                  const due = task.due_date ? dueLabel(task.due_date) : null;
                  return (
                    <li
                      key={task.id}
                      data-card
                      data-dragging={task.id === dragging ? '' : undefined}
                      className={`tk-card${task.id < 0 ? ' is-saving' : ''}${spot?.status === column.status && spot.index === visibleIndex && dragging !== null ? ' has-drop-before' : ''}`}
                      draggable={task.id > 0}
                      onDragStart={event => onDragStart(event, task.id)}
                      onDragEnd={onDragEnd}
                    >
                      <button type="button" className="tk-card-open" onClick={() => task.id > 0 && setEditing(task)} aria-label={`${task.title}. Open to edit`}>
                        <span className="tk-card-title">{task.title}</span>
                        {(due || task.assignee || task.notes) && (
                          <span className="tk-card-meta">
                            {due && <span className={`tk-due ${due.tone}`}>{due.text}</span>}
                            {task.notes && <span className="tk-has-notes">Notes</span>}
                            {task.assignee && <span className="tk-avatar" title={task.assignee}>{initials(task.assignee)}</span>}
                          </span>
                        )}
                      </button>
                      <span className="tk-card-move">
                        <button type="button" aria-label={`Move “${task.title}” to ${taskColumns[columnIndex - 1]?.label ?? ''}`} disabled={columnIndex === 0 || task.id < 0}
                          onClick={() => move(task.id, order[columnIndex - 1], 0)}><AdminIcon name="left" /></button>
                        <button type="button" aria-label={`Move “${task.title}” to ${taskColumns[columnIndex + 1]?.label ?? ''}`} disabled={columnIndex === order.length - 1 || task.id < 0}
                          onClick={() => move(task.id, order[columnIndex + 1], 0)}><AdminIcon name="right" /></button>
                      </span>
                    </li>
                  );
                })}
                {spot?.status === column.status && dragging !== null && spot.index >= visible.length && <li className="tk-drop-end" aria-hidden="true" />}
                {!cards.length && adding !== column.status && <li className="tk-empty-column">{column.status === 'done' ? 'Finished tasks land here.' : 'Nothing here yet.'}</li>}
              </ol>
            </section>
          );
        })}
      </div>

      <dialog ref={dialog} className="tk-dialog" onClose={() => setEditing(null)} aria-labelledby="edit-title">
        {editing && (
          <form onSubmit={saveTask} className="tk-form" key={editing.id}>
            <div className="tk-dialog-head">
              <h2 id="edit-title">Edit task</h2>
              <button type="button" className="tk-text-button" onClick={() => setEditing(null)}>Close</button>
            </div>
            <input type="hidden" name="id" value={editing.id} />
            <div className="field">
              <label htmlFor="task-title">Task</label>
              <input id="task-title" name="title" required maxLength={200} defaultValue={editing.title} />
            </div>
            <div className="field">
              <label htmlFor="task-notes">Notes <span className="optional">(optional)</span></label>
              <textarea id="task-notes" name="notes" maxLength={4000} defaultValue={editing.notes ?? ''} />
            </div>
            <div className="tk-form-row">
              <div className="field">
                <label htmlFor="task-status">Column</label>
                <select id="task-status" name="status" defaultValue={editing.status}>
                  {taskColumns.map(column => <option key={column.status} value={column.status}>{column.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="task-assignee">Who</label>
                <select id="task-assignee" name="assignee" defaultValue={editing.assignee ?? ''}>
                  <option value="">Nobody yet</option>
                  {[...new Set([...people, ...(editing.assignee ? [editing.assignee] : [])])].map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="task-due">Due</label>
                <input id="task-due" name="due" type="date" defaultValue={editing.due_date ?? ''} />
              </div>
            </div>
            {editing.created_by && <p className="field-hint">Added by {editing.created_by}</p>}
            <div className="tk-dialog-actions">
              <button type="submit" className="button is-small">Save <span className="arrow" aria-hidden="true">✓</span></button>
              <button type="button" className="admin-button is-small is-danger" onClick={removeTask}>{confirmDelete ? 'Click again to delete' : 'Delete task'}</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
