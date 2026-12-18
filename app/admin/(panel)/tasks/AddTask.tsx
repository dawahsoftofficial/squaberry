'use client';

import { useState } from 'react';
import AdminIcon from '../AdminIcon';
import { DropZone } from './Attachments';
import { AutoTextarea, fileProblem, namedFile, uploadTaskFile } from './task-ui';
import { formatBytes } from '@/lib/task-files';
import type { TaskAttachment, TaskColumn } from '@/lib/tasks';

// The "Add a task" popup. Clicking outside closes it but keeps what was typed (the draft lives in the
// board), so reopening carries on. Files dropped here upload once the task exists.

export type TaskDraft = { columnId: number; title: string; notes: string; assignee: string; due: string; files: File[] };

type Props = {
  draft: TaskDraft;
  setDraft: (update: (draft: TaskDraft) => TaskDraft) => void;
  columns: TaskColumn[];
  people: string[];
  onCreate: (draft: TaskDraft) => Promise<number | null>;
  onUploaded: (taskId: number, attachment: TaskAttachment) => void;
  onDone: () => void;
  onClose: () => void;
};

export default function AddTask({ draft, setDraft, columns, people, onCreate, onUploaded, onDone, onClose }: Props) {
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft(current => ({ ...current, [key]: value }));

  function addFiles(files: File[]) {
    const problems: string[] = [];
    const good = files.map(namedFile).filter(file => {
      const problem = fileProblem(file);
      if (problem) problems.push(problem);
      return !problem;
    });
    setErrors(problems);
    if (good.length) setDraft(current => ({ ...current, files: [...current.files, ...good] }));
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || saving) return;
    setSaving(true);
    const id = await onCreate(draft).catch(() => null);
    if (!id) { setSaving(false); setErrors(['The task couldn’t be saved. Try again.']); return; }
    const failed: string[] = [];
    for (const [index, file] of draft.files.entries()) {
      setProgress(`Uploading ${index + 1} of ${draft.files.length}: ${file.name}`);
      try {
        onUploaded(id, await uploadTaskFile(id, file, () => undefined));
      } catch (error) {
        failed.push(`${file.name}: ${error instanceof Error ? error.message : 'upload failed'}`);
      }
    }
    setSaving(false);
    setProgress(null);
    if (failed.length) { setErrors([`The task was added, but some files didn’t upload. Open the task to try again.`, ...failed]); onDone(); return; }
    onDone();
    onClose();
  }

  return (
    <form
      className="tk-add-task"
      onSubmit={create}
      onPaste={event => { const files = [...event.clipboardData.files]; if (files.length) { event.preventDefault(); addFiles(files); } }}
    >
      <header className="tk-detail-head">
        <h2 id="add-task-title">New task</h2>
        <button type="button" className="tk-icon-button" aria-label="Close" onClick={onClose}><AdminIcon name="close" /></button>
      </header>
      <div className="field">
        <label htmlFor="add-title">Task</label>
        <input id="add-title" value={draft.title} maxLength={200} required autoFocus autoComplete="off" placeholder="What needs doing?" onChange={event => set('title', event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="add-notes">Description <span className="optional">(optional)</span></label>
        <AutoTextarea id="add-notes" value={draft.notes} maxLength={4000} rows={3} placeholder="Add more detail…" onChange={event => set('notes', event.target.value)} />
      </div>
      <div className="tk-form-row">
        <div className="field">
          <label htmlFor="add-column">Column</label>
          <select id="add-column" value={draft.columnId} onChange={event => set('columnId', Number(event.target.value))}>
            {columns.map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="add-assignee">Assign to</label>
          <select id="add-assignee" value={draft.assignee} onChange={event => set('assignee', event.target.value)}>
            <option value="">Nobody yet</option>
            {people.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="add-due">Due date</label>
          <input id="add-due" type="date" value={draft.due} onChange={event => set('due', event.target.value)} />
        </div>
      </div>
      <div className="tk-detail-section">
        <h3>Attachments {draft.files.length > 0 && <b>{draft.files.length}</b>}</h3>
        {draft.files.length > 0 && (
          <ul className="tk-queued">
            {draft.files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <AdminIcon name="paperclip" /><span>{file.name}</span><small>{formatBytes(file.size)}</small>
                <button type="button" className="tk-icon-button" aria-label={`Remove ${file.name}`} onClick={() => setDraft(current => ({ ...current, files: current.files.filter((_, i) => i !== index) }))}><AdminIcon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <DropZone onFiles={addFiles} />
      </div>
      {errors.length > 0 && <div className="tk-errors" role="alert">{errors.map(error => <p key={error}>{error}</p>)}</div>}
      <div className="tk-dialog-actions">
        <button type="submit" className="button is-small" disabled={!draft.title.trim() || saving}>
          {saving ? (progress ?? 'Adding…') : 'Add task'} {!saving && <span className="arrow" aria-hidden="true">+</span>}
        </button>
        <button type="button" className="tk-text-button" onClick={() => { setDraft(current => ({ columnId: current.columnId, title: '', notes: '', assignee: '', due: '', files: [] })); onClose(); }}>Discard</button>
      </div>
    </form>
  );
}
