'use client';

import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import AdminIcon from '../AdminIcon';
import ChildTasks, { type Child } from './ChildTasks';
import CopyPrompt from './CopyPrompt';
import { AutoTextarea, dueLabel, initials, Linkify, useFileDrag, useMenu } from './task-ui';
import { hoursText, isClientName } from '@/lib/task-meta';
import type { Task } from '@/lib/tasks';

// One card. Click the title or description to edit it right there; click anywhere else on the card
// (or the open icon) for the full task. The person button assigns it in two clicks, and files dropped
// on the card are attached to it.

type Props = {
  task: Task;
  childTasks: Child[];
  projectName: string;
  done: boolean;
  people: string[];
  dragging: boolean;
  dropBefore: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  leftName?: string;
  rightName?: string;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
  onOpen: () => void;
  onSave: (fields: { title?: string; notes?: string | null; assignee?: string | null }) => void;
  onMove: (direction: -1 | 1) => void;
  onFiles: (files: File[]) => void;
  onDelete: () => void;
  onAddChild: (title: string) => void;
  onToggleChild: (child: Child) => void;
  onOpenTask: (id: number) => void;
};

function Assign({ task, people, onSave }: Pick<Props, 'task' | 'people' | 'onSave'>) {
  const menu = useMenu<HTMLDivElement>();
  return (
    <div className="tk-assign" ref={menu.ref}>
      <button
        type="button"
        className={task.assignee ? 'tk-avatar-button' : 'tk-icon-button tk-assign-empty'}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        aria-label={task.assignee ? `Assigned to ${task.assignee}. Change` : 'Assign'}
        title={task.assignee ?? 'Assign'}
        onClick={() => menu.setOpen(!menu.open)}
      >
        {task.assignee ? <span className="tk-avatar">{initials(task.assignee)}</span> : <AdminIcon name="assign" />}
      </button>
      {menu.open && (
        <div className="tk-menu-list" role="menu" aria-label="Assign to">
          <p className="tk-menu-title">Assign to</p>
          {people.map(name => (
            <button key={name} type="button" role="menuitemradio" aria-checked={task.assignee === name}
              onClick={() => { onSave({ assignee: name }); menu.setOpen(false); }}>
              <span className="tk-avatar">{initials(name)}</span>{name}{task.assignee === name && <AdminIcon name="check" />}
            </button>
          ))}
          {task.assignee && (
            <button type="button" role="menuitem" className="tk-menu-quiet" onClick={() => { onSave({ assignee: null }); menu.setOpen(false); }}>Unassign</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Two clicks: the bin turns into "Delete?" and goes back by itself if it isn't pressed again. */
function QuickDelete({ title, childCount, onDelete }: { title: string; childCount: number; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 4000);
    return () => window.clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      className={`tk-icon-button tk-card-delete${asking ? ' is-confirm' : ''}`}
      aria-label={asking ? `Delete “${title}”${childCount ? ` and its ${childCount} child ${childCount === 1 ? 'task' : 'tasks'}` : ''} for good` : `Delete “${title}”`}
      title={asking ? 'Click again to delete for good' : 'Delete'}
      onClick={() => { if (asking) onDelete(); else setAsking(true); }}
      onBlur={() => setAsking(false)}
    >
      {asking ? (childCount ? `Delete all ${childCount + 1}?` : 'Delete?') : <AdminIcon name="trash" />}
    </button>
  );
}

export default function TaskCard(props: Props) {
  const { task, childTasks, done, people, dragging, dropBefore, onOpen, onSave, onFiles } = props;
  const [editing, setEditing] = useState<'title' | 'notes' | null>(null);
  const [draft, setDraft] = useState('');
  const [addingChild, setAddingChild] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const notesRef = useRef<HTMLParagraphElement>(null);
  const saving = task.id < 0;
  const fileDrag = useFileDrag(files => { if (!saving) onFiles(files); }, { stop: true });
  const fileOver = fileDrag.over && !saving;

  // Show "Read more" only when the description is longer than three lines.
  useLayoutEffect(() => {
    const box = notesRef.current;
    if (!box) { setClamped(false); return; }
    const check = () => setClamped(box.scrollHeight > box.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, [task.notes, expanded, editing]);

  function start(field: 'title' | 'notes') {
    if (saving) return;
    setDraft(field === 'title' ? task.title : task.notes ?? '');
    setEditing(field);
  }

  function finish(save: boolean) {
    if (save && editing === 'title') {
      const clean = draft.replace(/\s+/g, ' ').trim();
      if (clean && clean !== task.title) onSave({ title: clean });
    }
    if (save && editing === 'notes') {
      const clean = draft.trim();
      if (clean !== (task.notes ?? '')) onSave({ notes: clean || null });
    }
    setEditing(null);
  }

  const due = task.due_date ? dueLabel(task.due_date) : null;

  return (
    <li
      data-card
      data-dragging={dragging ? '' : undefined}
      className={`tk-card${saving ? ' is-saving' : ''}${dropBefore ? ' has-drop-before' : ''}${fileOver ? ' is-file-over' : ''}${editing ? ' is-editing' : ''}`}
      draggable={!editing && !addingChild && !saving}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      {...fileDrag.props}
      onClick={event => {
        if (editing || saving) return;
        if ((event.target as HTMLElement).closest('button, a, textarea, input, [data-no-open]')) return;
        onOpen();
      }}
    >
      {!saving && <button type="button" className="tk-icon-button tk-card-child" aria-label={`Add a child task to “${task.title}”`} title="Add a child task" onClick={() => setAddingChild(true)}><AdminIcon name="addChild" /></button>}
      {editing === 'title' ? (
        <AutoTextarea
          className="tk-inline-input tk-inline-title"
          value={draft}
          rows={1}
          maxLength={200}
          autoFocus
          aria-label="Task title"
          onFocus={event => event.currentTarget.select()}
          onChange={event => setDraft(event.target.value.replace(/\n/g, ' '))}
          onBlur={() => finish(true)}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); finish(true); }
            if (event.key === 'Escape') { event.preventDefault(); finish(false); }
          }}
        />
      ) : (
        <button type="button" className="tk-card-title" onClick={() => start('title')} title="Click to edit">{task.title}</button>
      )}

      {editing === 'notes' ? (
        <AutoTextarea
          className="tk-inline-input tk-inline-notes"
          value={draft}
          rows={2}
          maxLength={4000}
          autoFocus
          placeholder="Add a description…"
          aria-label="Task description"
          onChange={event => setDraft(event.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); finish(true); }
            if (event.key === 'Escape') { event.preventDefault(); finish(false); }
          }}
        />
      ) : task.notes ? (
        <div className="tk-card-notes" data-no-open>
          <p ref={notesRef} className={expanded ? 'is-expanded' : undefined} onClick={() => start('notes')} title="Click to edit"><Linkify text={task.notes} /></p>
          {(clamped || expanded) && (
            <button type="button" className="tk-read-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Read more'}</button>
          )}
        </div>
      ) : null}

      <ChildTasks items={childTasks} limit={5} adding={addingChild} setAdding={setAddingChild} onAdd={props.onAddChild} onToggle={props.onToggleChild} onOpen={props.onOpenTask} />

      <div className="tk-card-foot">
        {due && <span className={`tk-due ${done ? '' : due.tone}`}>{due.text}</span>}
        {isClientName(task.created_by) && <span className="tk-client-tag" title={`Added by ${task.created_by}`}>From client</span>}
        {task.email_id ? <span className="tk-email-tag" title={`From an email ${task.created_by} forwarded`}><AdminIcon name="mail" />Email</span> : null}
        {task.minutes ? <span className="tk-count-chip" title={`${hoursText(task.minutes)} hours spent${task.minutes_estimated ? ' (an estimate)' : ''}`}><AdminIcon name="clock" />{task.minutes_estimated ? '~' : ''}{hoursText(task.minutes)}h</span> : null}
        {task.comment_count > 0 && <span className="tk-count-chip" title={`${task.comment_count} comments`}><AdminIcon name="comment" />{task.comment_count}</span>}
        {task.attachment_count > 0 && <span className="tk-count-chip" title={`${task.attachment_count} attachments`}><AdminIcon name="paperclip" />{task.attachment_count}</span>}
        {!task.notes && !saving && editing !== 'notes' && <button type="button" className="tk-add-notes" onClick={() => start('notes')}>+ Description</button>}
        <span className="tk-foot-space" />
        {!saving && <QuickDelete title={task.title} childCount={childTasks.length} onDelete={props.onDelete} />}
        {!saving && <CopyPrompt task={task} projectName={props.projectName} childTasks={childTasks} />}
        {!saving && <Assign task={task} people={people} onSave={onSave} />}
        {!saving && <button type="button" className="tk-icon-button" aria-label={`Open “${task.title}”`} title="Open" onClick={onOpen}><AdminIcon name="open" /></button>}
      </div>

      {!saving && (
        <div className="tk-card-move">
          <button type="button" aria-label={`Move to ${props.leftName ?? ''}`} disabled={!props.canMoveLeft} onClick={() => props.onMove(-1)}><AdminIcon name="left" /></button>
          <button type="button" aria-label={`Move to ${props.rightName ?? ''}`} disabled={!props.canMoveRight} onClick={() => props.onMove(1)}><AdminIcon name="right" /></button>
        </div>
      )}
      {fileOver && <div className="tk-card-drop" aria-hidden="true"><AdminIcon name="paperclip" /> Drop to attach</div>}
    </li>
  );
}
