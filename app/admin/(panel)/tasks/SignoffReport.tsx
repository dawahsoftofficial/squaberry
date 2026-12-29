import type { SignoffFacts, SignoffTask } from '@/lib/signoff';

// The body of a sign-off report, shown before signing off and on the Reports page.

const day = (value: string, options: Intl.DateTimeFormatOptions) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
export const longDay = (value: string) => day(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function List({ title, tone, tasks, team, empty }: { title: string; tone: string; tasks: SignoffTask[]; team: boolean; empty?: string }) {
  if (!tasks.length && !empty) return null;
  return (
    <section className={`so-list ${tone}`}>
      <h3>{title} <b>{tasks.length}</b></h3>
      {tasks.length ? (
        <ul>
          {tasks.map(task => (
            <li key={task.id}>
              <span>{task.title}</span>
              <small>{[task.project, team ? task.assignee || 'Nobody' : '', task.due && tone === 'is-due' ? `due ${day(task.due, { day: 'numeric', month: 'short' })}` : ''].filter(Boolean).join(' · ')}</small>
              {task.reason && <q>{task.reason}</q>}
            </li>
          ))}
        </ul>
      ) : <p className="tk-quiet">{empty}</p>}
    </section>
  );
}

export function SignoffCounts({ facts }: { facts: SignoffFacts }) {
  return (
    <dl className="so-counts">
      <div className="is-done"><dt>Done today</dt><dd>{facts.done.length}</dd></div>
      <div className="is-doing"><dt>In progress</dt><dd>{facts.doing.length}</dd></div>
      <div className="is-due"><dt>Due, not done</dt><dd>{facts.due.length}</dd></div>
      <div><dt>Not started</dt><dd>{facts.waiting}</dd></div>
    </dl>
  );
}

export function SignoffLists({ facts }: { facts: SignoffFacts }) {
  const team = facts.scope === 'team';
  return (
    <div className="so-lists">
      <List title="Done today" tone="is-done" tasks={facts.done} team={team} empty="Nothing was finished today." />
      <List title="Due, not done" tone="is-due" tasks={facts.due} team={team} />
      <List title="In progress" tone="is-doing" tasks={facts.doing} team={team} empty="Nothing is in progress." />
      {facts.note && <section className="so-list"><h3>Note</h3><p>{facts.note}</p></section>}
    </div>
  );
}

/** The report as plain text, to paste into WhatsApp or an email. */
export function signoffText(facts: SignoffFacts, summary: string): string {
  const team = facts.scope === 'team';
  const lines = (title: string, tasks: SignoffTask[]) => (tasks.length
    ? `\n\n${title} (${tasks.length})\n${tasks.map(task => `- ${task.title} [${task.project}${team ? `, ${task.assignee || 'nobody'}` : ''}]${task.reason ? `: ${task.reason}` : ''}`).join('\n')}`
    : '');
  return `Sign-off report, ${longDay(facts.day)}\n${team ? 'Whole team' : facts.author}\n\n${summary}${lines('Done today', facts.done)}${lines('Due, not done', facts.due)}${lines('In progress', facts.doing)}${facts.note ? `\n\nNote: ${facts.note}` : ''}`;
}
