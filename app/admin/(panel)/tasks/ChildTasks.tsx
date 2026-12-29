'use client';

import { useState } from 'react';
import AdminIcon from '../AdminIcon';
import { dueLabel, initials } from './task-ui';
import type { Task } from '@/lib/tasks';

// The child tasks under a card, on the board and in the task popup. Each is a task of its own (person, due
// date, comments), so its name opens it; the tick marks it done or puts it back.

export type Child = Task & { done: boolean };
type Props = {
  items: Child[];
  /** Show this many at first (the board keeps long lists short). */
  limit?: number;
  adding: boolean;
  setAdding: (adding: boolean) => void;
  onAdd: (title: string) => void;
  onToggle: (child: Child) => void;
  onOpen: (id: number) => void;
};

export default function ChildTasks({ items, limit = Infinity, adding, setAdding, onAdd, onToggle, onOpen }: Props) {
  const [title, setTitle] = useState('');
  const [all, setAll] = useState(false);
  const shown = all || items.length <= limit + 1 ? items : items.slice(0, limit);

  function add() {
    const clean = title.replace(/\s+/g, ' ').trim();
    if (clean) onAdd(clean);
    setTitle('');
    return Boolean(clean);
  }

  if (!items.length && !adding) return null;
  return (
    <div className="tk-children" data-no-open>
      {items.length > 0 && (
        <ul aria-label="Child tasks">
          {shown.map(child => {
            const due = child.due_date && !child.done ? dueLabel(child.due_date) : null;
            const saving = child.id < 0;
            return (
              <li key={child.id} className={child.done ? 'is-done' : undefined}>
                <button type="button" className="tk-tick" role="checkbox" aria-checked={child.done} aria-label={`“${child.title}” is done`} disabled={saving} onClick={() => onToggle(child)}>{child.done && <AdminIcon name="check" />}</button>
                <button type="button" className="tk-child-title" disabled={saving} title="Open" onClick={() => onOpen(child.id)}>{child.title}</button>
                {due && <span className={`tk-due ${due.tone}`}>{due.text}</span>}
                {child.assignee && <span className="tk-avatar" title={child.assignee}>{initials(child.assignee)}<span className="visually-hidden">, {child.assignee}</span></span>}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > limit + 1 && <button type="button" className="tk-read-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
      {adding && (
        <input
          className="tk-inline-input tk-child-input"
          value={title}
          maxLength={200}
          autoFocus
          placeholder="Child task, then Enter"
          aria-label="New child task"
          enterKeyHint="done"
          onChange={event => setTitle(event.target.value)}
          onBlur={() => { add(); setAdding(false); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            // Enter adds it and stays for the next one; Enter on an empty line finishes.
            if (event.key === 'Enter') { event.preventDefault(); if (!add()) setAdding(false); }
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTitle(''); setAdding(false); }
          }}
        />
      )}
    </div>
  );
}
