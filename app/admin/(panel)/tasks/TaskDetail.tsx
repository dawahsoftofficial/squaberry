'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createNoteAction } from '../../drive-actions';
import { addCommentAction, attachmentNamesAction, deleteCommentAction, getTaskDetailAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import Attachments, { DropZone, UploadList, useUploads } from './Attachments';
import ChildTasks, { type Child } from './ChildTasks';
import CopyPrompt from './CopyPrompt';
import { AutoTextarea, initials, Linkify, timeAgo, useFileDrag } from './task-ui';
import { hoursText, isClientName, isDay, readHours } from '@/lib/task-meta';
import type { Task, TaskAttachment, TaskColumn, TaskComment, TaskProject } from '@/lib/tasks';

// The task popup. Everything saves as you go (title and description when you leave the field, the
// rest at once), so closing it by clicking outside never loses anything.

type Props = {
  task: Task;
  /** The card this one sits under, if it's a child task. */
  parent: Task | null;
  childTasks: Child[];
  project: TaskProject;
  projects: TaskProject[];
  columns: TaskColumn[];
  people: string[];
  onSave: (fields: { title?: string; notes?: string | null; assignee?: string | null; start?: string | null; due?: string | null; minutes?: number | null }) => void;
  onMove: (columnId: number) => void;
  onMoveProject: (project: TaskProject) => void;
  onDelete: () => void;
  onCounts: (counts: { comment_count?: number; attachment_count?: number }) => void;
  onClose: () => void;
  onAddChild: (title: string) => void;
  onToggleChild: (child: Child) => void;
  onOpenTask: (id: number) => void;
};

/**
 * A date that saves itself. A date field reports every keystroke (typing 2027 passes through the year 0002, and
 * the 15th through the 1st), so it waits for a pause, for you to leave the field, or for the popup to close.
 */
function DateField({ id, label, value, max, onSave }: { id: string; label: string; value: string | null; max?: string | null; onSave: (day: string | null, capped: boolean) => void }) {
  const [draft, setDraft] = useState(value ?? '');
  const waiting = useRef<{ day: string; timer: number } | null>(null);
  const latest = useRef({ value, max, onSave });
  latest.current = { value, max, onSave };
  useEffect(() => { if (!waiting.current) setDraft(value ?? ''); }, [value]);

  function settle() {
    const next = waiting.current;
    if (!next) return;
    window.clearTimeout(next.timer);
    waiting.current = null;
    const { value: before, max: last, onSave: send } = latest.current, capped = Boolean(last && next.day > last), day = capped ? last! : next.day;
    if (capped) setDraft(day);
    if (capped || day !== (before ?? '')) send(day || null, capped);
  }
  function change(day: string, delay = 900) {
    setDraft(day);
    window.clearTimeout(waiting.current?.timer);
    waiting.current = day && !isDay(day) ? null : { day, timer: window.setTimeout(settle, delay) };
  }
  useEffect(() => settle, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="field tk-date">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} type="date" value={draft} min="2000-01-01" max={max ?? '2099-12-31'}
        // Half a date reads as an empty one; that isn't someone clearing it.
        onChange={event => { if (event.target.value || !event.target.validity.badInput) change(event.target.value); }}
        onBlur={() => { settle(); if (draft && !isDay(draft)) setDraft(value ?? ''); }}
      />
      {draft && <button type="button" className="tk-text-button" onClick={() => { change(''); settle(); }}>Clear<span className="visually-hidden"> the {label.toLowerCase()}</span></button>}
    </div>
  );
}

/** Hours spent, typed as 2.5, 2h 30m or 45m. Saves when you leave it. */
function TimeField({ minutes, estimated, onSave }: { minutes: number | null; estimated: boolean; onSave: (minutes: number | null) => void }) {
  const shown = minutes === null ? '' : hoursText(minutes);
  const [draft, setDraft] = useState(shown);
  const [wrong, setWrong] = useState(false);
  useEffect(() => setDraft(shown), [shown]);
  function settle() {
    if (draft.trim() === shown) { setWrong(false); return; }
    const read = readHours(draft);
    setWrong(read === undefined);
    if (read !== undefined) onSave(read);
  }
  return (
    <div className="field">
      <label htmlFor="detail-time">Hours spent</label>
      <input id="detail-time" value={draft} placeholder="e.g. 2.5" autoComplete="off" maxLength={12} aria-invalid={wrong || undefined} aria-describedby={wrong || estimated ? 'detail-time-note' : undefined}
        onChange={event => setDraft(event.target.value)} onBlur={settle} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      {wrong ? <p className="field-error" id="detail-time-note" role="alert">Type hours, such as 2.5 or 2h 30m.</p>
        : estimated && <p className="tk-quiet" id="detail-time-note">An estimate from an AI. <button type="button" className="tk-link-button" onClick={() => onSave(minutes)}>It’s right</button></p>}
    </div>
  );
}

export default function TaskDetail({ task, parent, childTasks, project, projects, columns, people, onSave, onMove, onMoveProject, onDelete, onCounts, onClose, onAddChild, onToggleChild, onOpenTask }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [editingNotes, setEditingNotes] = useState(false);
  const [comments, setComments] = useState<TaskComment[] | null>(null);
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [driveNotes, setDriveNotes] = useState<{ id: number; title: string; by: string; at: string }[]>([]);
  const [comment, setComment] = useState('');
  const [forClient, setForClient] = useState(false);
  const [posting, setPosting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [startNote, setStartNote] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { uploads, upload, dismiss } = useUploads(task.id, attachment => setAttachments(current => [...current, attachment]));
  const fileDrag = useFileDrag(files => void upload(files));

  // Keep the card's comment and file counts in step with what's here.
  useEffect(() => { if (loaded) onCounts({ attachment_count: attachments.length }); }, [loaded, attachments.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (comments) onCounts({ comment_count: comments.length }); }, [comments?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true;
    getTaskDetailAction(task.id).then(detail => {
      if (!live) return;
      setComments(detail.comments);
      setAttachments(detail.attachments);
      setDriveNotes(detail.driveNotes);
      setLoaded(true);
    }).catch(() => live && setComments([]));
    return () => { live = false; };
  }, [task.id]);

  // Files are named after the task and its project, so the names follow when either changes.
  useEffect(() => {
    if (!loaded || !attachments.length) return;
    let live = true;
    attachmentNamesAction(task.id).then(names => { if (live) setAttachments(current => current.map(file => ({ ...file, drive_name: names[file.id] ?? file.drive_name }))); }).catch(() => undefined);
    return () => { live = false; };
  }, [task.title, project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function writeNote() {
    const id = await createNoteAction(project.id, `t${task.id}`).catch(() => null);
    if (id) router.push(`/admin/drive/notes/${id}`);
  }

  const column = columns.find(item => item.id === task.column_id);
  const shared = project.share_mode !== 'private';

  function saveTitle() {
    const clean = title.replace(/\s+/g, ' ').trim();
    if (!clean) { setTitle(task.title); return; }
    if (clean !== task.title) onSave({ title: clean });
  }

  function saveNotes() {
    setEditingNotes(false);
    const clean = notes.trim();
    if (clean !== (task.notes ?? '')) onSave({ notes: clean || null });
  }

  async function postComment() {
    const body = comment.trim();
    if (!body || posting) return;
    setPosting(true);
    const saved = await addCommentAction(task.id, body, shared && forClient).catch(() => null);
    setPosting(false);
    if (!saved) return;
    setComment('');
    setForClient(false);
    setComments(current => [...(current ?? []), saved]);
  }

  function removeComment(id: number) {
    setComments(current => (current ?? []).filter(item => item.id !== id));
    void deleteCommentAction(id);
  }

  return (
    <div
      className={`tk-detail${fileDrag.over ? ' is-dropping' : ''}`}
      {...fileDrag.props}
      onPaste={event => {
        const files = [...event.clipboardData.files];
        if (!files.length) return;
        event.preventDefault();
        void upload(files);
      }}
    >
      <header className="tk-detail-head">
        <p className="tk-crumb"><span>{project.name}</span><AdminIcon name="right" />{parent && <><button type="button" className="tk-text-button" onClick={() => onOpenTask(parent.id)}>{parent.title}</button><AdminIcon name="right" /></>}<span>{column?.name ?? 'Task'}</span></p>
        <button type="button" className="tk-icon-button" aria-label="Close" onClick={onClose}><AdminIcon name="close" /></button>
      </header>

      <div className="tk-detail-body">
        <div className="tk-detail-main">
          <label className="visually-hidden" htmlFor="detail-title">Task title</label>
          <AutoTextarea
            id="detail-title"
            className="tk-detail-title"
            value={title}
            maxLength={200}
            rows={1}
            onChange={event => setTitle(event.target.value.replace(/\n/g, ' '))}
            onBlur={saveTitle}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
          />

          <section className="tk-detail-section" aria-labelledby="detail-desc-label">
            <h3 id="detail-desc-label">Description</h3>
            {editingNotes ? (
              <AutoTextarea
                className="tk-detail-notes"
                value={notes}
                maxLength={4000}
                rows={3}
                autoFocus
                placeholder="Add more detail…"
                aria-labelledby="detail-desc-label"
                onChange={event => setNotes(event.target.value)}
                onBlur={saveNotes}
                onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur(); } }}
              />
            ) : (
              // Shown as text so links work; click (or Enter) anywhere else on it to edit.
              <div
                className={`tk-detail-notes tk-notes-view${notes.trim() ? '' : ' is-empty'}`}
                role="button"
                tabIndex={0}
                aria-label={notes.trim() ? 'Description. Click to edit' : 'Add a description'}
                onClick={() => setEditingNotes(true)}
                onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) { event.preventDefault(); setEditingNotes(true); } }}
              >
                {notes.trim() ? <Linkify text={notes} /> : 'Add more detail…'}
              </div>
            )}
          </section>

          {!parent && (
            <section className="tk-detail-section" aria-labelledby="detail-children-label">
              <h3 id="detail-children-label">Child tasks {childTasks.length > 0 && <b>{childTasks.filter(child => child.done).length}/{childTasks.length}</b>}</h3>
              <ChildTasks items={childTasks} adding={addingChild} setAdding={setAddingChild} onAdd={onAddChild} onToggle={onToggleChild} onOpen={onOpenTask} />
              {!addingChild && <button type="button" className="tk-tool tk-add-child" onClick={() => setAddingChild(true)}><AdminIcon name="plus" /> Add a child task</button>}
              {shared && childTasks.length > 0 && <p className="tk-quiet">The client can’t see child tasks.</p>}
            </section>
          )}

          <section className="tk-detail-section" aria-labelledby="detail-files-label">
            <h3 id="detail-files-label">Files and notes {attachments.length + driveNotes.length > 0 && <b>{attachments.length + driveNotes.length}</b>}</h3>
            <Attachments
              attachments={attachments}
              onDeleted={id => setAttachments(current => current.filter(item => item.id !== id))}
            />
            <UploadList uploads={uploads} dismiss={dismiss} />
            <DropZone onFiles={files => void upload(files)} />
            {driveNotes.length > 0 && <ul className="dv-task-notes">{driveNotes.map(note => <li key={note.id}><Link href={`/admin/drive/notes/${note.id}`}><AdminIcon name="note" /><span>{note.title || 'Untitled note'}</span><small>{note.by} · {timeAgo(note.at)}</small></Link></li>)}</ul>}
            <div className="dv-task-links">
              <button type="button" className="tk-tool" onClick={() => void writeNote()}><AdminIcon name="noteAdd" /> Write a note</button>
              <Link className="tk-tool" href={`/admin/drive/${project.id}?task=${parent?.id ?? task.id}`}><AdminIcon name="drive" /> Open in Drive</Link>
            </div>
          </section>

          <section className="tk-detail-section" aria-labelledby="detail-comments-label">
            <h3 id="detail-comments-label">Comments {comments && comments.length > 0 && <b>{comments.length}</b>}</h3>
            {comments === null ? <p className="tk-quiet">Loading…</p> : (
              <ol className="tk-comments">
                {comments.map(item => (
                  <li key={item.id}>
                    <span className="tk-avatar" aria-hidden="true">{initials(item.author)}</span>
                    <div>
                      <p className="tk-comment-meta"><b>{item.author}</b> <time dateTime={item.created_at}>{timeAgo(item.created_at)}</time>{shared && item.for_client && !isClientName(item.author) ? ' · Client can see this' : ''}</p>
                      <p className="tk-comment-body"><Linkify text={item.body} /></p>
                    </div>
                    <button type="button" className="tk-icon-button tk-comment-delete" aria-label="Delete comment" onClick={() => removeComment(item.id)}><AdminIcon name="trash" /></button>
                  </li>
                ))}
              </ol>
            )}
            <form className="tk-comment-form" onSubmit={event => { event.preventDefault(); void postComment(); }}>
              <label className="visually-hidden" htmlFor="new-comment">Write a comment</label>
              <AutoTextarea
                id="new-comment"
                value={comment}
                rows={2}
                maxLength={4000}
                placeholder="Write a comment… (Ctrl+Enter to post)"
                onChange={event => setComment(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void postComment(); } }}
              />
              <div className="tk-comment-options">
                <button type="submit" className="button is-small" disabled={!comment.trim() || posting}>{posting ? 'Posting…' : 'Comment'}</button>
                {shared && <label><input type="checkbox" checked={forClient} onChange={event => setForClient(event.target.checked)} /> Client can see this</label>}
              </div>
            </form>
          </section>
        </div>

        <aside className="tk-detail-side" aria-label="Task details">
          <div className="field">
            <label htmlFor="detail-project">Project</label>
            <select id="detail-project" value={project.id} onChange={event => { const target = projects.find(item => item.id === Number(event.target.value)); if (target) onMoveProject(target); }}>
              {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="detail-column">Column</label>
            <select id="detail-column" value={task.column_id} onChange={event => onMove(Number(event.target.value))}>
              {columns.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="detail-assignee">Assigned to</label>
            <select id="detail-assignee" value={task.assignee ?? ''} onChange={event => onSave({ assignee: event.target.value || null })}>
              <option value="">Nobody yet</option>
              {[...new Set([...people, ...(task.assignee ? [task.assignee] : [])])].map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          <DateField id="detail-start" label="Start date" value={task.start_date} max={task.due_date} onSave={(start, capped) => { setStartNote(capped); onSave({ start }); }} />
          {startNote && <p className="tk-quiet" role="status">It can’t start after it’s due, so it starts on the due date.</p>}
          <DateField id="detail-due" label="Due date" value={task.due_date} onSave={due => { setStartNote(false); onSave({ due }); }} />
          <TimeField key={task.id} minutes={task.minutes ?? null} estimated={Boolean(task.minutes_estimated)} onSave={minutes => onSave({ minutes })} />
          {task.created_by && <p className="tk-quiet">Added by {task.created_by}{task.created_at ? `, ${timeAgo(task.created_at)}` : ''}</p>}
          <CopyPrompt task={task} projectName={project.name} childTasks={childTasks} labelled />
          <button
            type="button"
            className={`admin-button is-small is-danger tk-delete${confirmDelete ? ' is-confirm' : ''}`}
            onBlur={() => setConfirmDelete(false)}
            onClick={() => { if (confirmDelete) onDelete(); else setConfirmDelete(true); }}
          >
            <AdminIcon name="trash" /> {confirmDelete ? (childTasks.length ? `Click again to delete it and ${childTasks.length} child ${childTasks.length === 1 ? 'task' : 'tasks'}` : 'Click again to delete') : 'Delete task'}
          </button>
        </aside>
      </div>
      {fileDrag.over && <div className="tk-drop-overlay" aria-hidden="true"><AdminIcon name="upload" /> Drop to attach</div>}
    </div>
  );
}
