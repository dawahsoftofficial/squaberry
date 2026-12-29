'use client';

import AdminIcon from '../AdminIcon';
import { addDrafts, mediaOf, updateTurn, type Draft, type Turn } from './manager-chat';
import { AutoTextarea } from './task-ui';
import type { SuggestedTask } from '@/lib/task-ai';
import type { TaskProject } from '@/lib/tasks';

// New tasks the AI manager has written, under its reply. Everything can be changed first; they're added
// with the button, or by telling the manager to.

const firstName = (name: string) => name.split(/\s+/)[0];

export default function ManagerDrafts({ turn, projects, people }: { turn: Turn; projects: TaskProject[]; people: string[] }) {
  const drafts = turn.drafts ?? [];
  const pictures = mediaOf(turn.id)?.pictures ?? [];
  const keep = (next: Draft[]) => updateTurn(turn.id, { drafts: next.length ? next : undefined });
  const change = (key: number, fields: Partial<SuggestedTask>) => keep(drafts.map(draft => (draft.key === key ? { ...draft, ...fields } : draft)));
  const ready = drafts.filter(draft => draft.title.trim()).length;
  /** The people to offer for a draft nobody has yet: the manager's pick first. */
  const offered = (draft: Draft) => [...new Set([...(draft.suggested ? [draft.suggested] : []), ...people])].slice(0, 5);

  return (
    <div className="tk-drafts">
      <ol className="tk-suggestions">
        {drafts.map((draft, index) => (
          <li key={draft.key}>
            <div className="tk-suggestion-head">
              <AutoTextarea className="tk-suggestion-title" rows={1} value={draft.title} maxLength={200} aria-label={`Task ${index + 1}`} onChange={event => change(draft.key, { title: event.target.value.replace(/\n/g, ' ') })} />
              <button type="button" className="tk-icon-button" aria-label={`Leave out “${draft.title}”`} title="Leave out" disabled={turn.adding} onClick={() => keep(drafts.filter(item => item.key !== draft.key))}><AdminIcon name="close" /></button>
            </div>
            <AutoTextarea className="tk-suggestion-notes" rows={1} value={draft.notes} maxLength={4000} placeholder="Add a description…" aria-label={`Description of task ${index + 1}`} onChange={event => change(draft.key, { notes: event.target.value })} />
            {draft.pictures.some(place => pictures[place]) && (
              <ul className="tk-pictures" aria-label="Pictures for this task">
                {draft.pictures.flatMap(place => (pictures[place] ? [
                  <li key={pictures[place].key}>
                    <img src={pictures[place].url} alt={pictures[place].file.name} />
                    <button type="button" aria-label={`Leave ${pictures[place].file.name} off this task`} title="Leave off this task" onClick={() => change(draft.key, { pictures: draft.pictures.filter(item => item !== place) })}><AdminIcon name="close" /></button>
                  </li>,
                ] : []))}
              </ul>
            )}
            {!draft.assignee && (
              <div className="tk-who" role="group" aria-label={`Who is doing task ${index + 1}?`}>
                <span>Who’s doing this?</span>
                {offered(draft).map(name => (
                  <button key={name} type="button" className={name === draft.suggested ? 'is-pick' : undefined} title={name} onClick={() => change(draft.key, { assignee: name })}>{firstName(name)}</button>
                ))}
              </div>
            )}
            <div className="tk-draft-fields">
              <select value={draft.projectId} aria-label={`Project of task ${index + 1}`} onChange={event => change(draft.key, { projectId: Number(event.target.value) })}>
                {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <select value={draft.assignee} aria-label={`Who task ${index + 1} is assigned to`} onChange={event => change(draft.key, { assignee: event.target.value })}>
                <option value="">Nobody yet</option>
                {people.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
              <input type="date" value={draft.due} aria-label={`Due date of task ${index + 1}`} onChange={event => change(draft.key, { due: event.target.value })} />
            </div>
          </li>
        ))}
      </ol>
      {turn.error && <p className="tk-errors" role="alert">{turn.error}</p>}
      <button type="button" className="button is-small" disabled={turn.adding || !ready} onClick={() => void addDrafts(turn.id)}>{turn.adding ? 'Adding…' : ready === 1 ? 'Add this task' : `Add ${ready} tasks`}</button>
    </div>
  );
}
