import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import TaskViews from '../TaskViews';
import { initials } from '../task-ui-text';
import { requireAdmin } from '@/lib/auth';
import { listTeamUsers } from '@/lib/data';
import { teamProgress, type PlanTask, type TeamProgress } from '@/lib/task-plan';

export const metadata: Metadata = { title: 'Team progress' };

const percent = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Bar({ done, total, colour }: { done: number; total: number; colour?: string }) {
  return <span className="tm-bar" style={{ '--part': `${percent(done, total)}%`, ...(colour ? { '--colour': colour } : {}) } as CSSProperties} aria-hidden="true" />;
}

function List({ title, tasks, day, tone }: { title: string; tasks: PlanTask[]; day: string; tone?: string }) {
  if (!tasks.length) return null;
  return (
    <div className={`tm-list${tone ? ` is-${tone}` : ''}`}>
      <h3>{title} <span>{tasks.length}</span></h3>
      <ul>
        {tasks.slice(0, 5).map(task => (
          <li key={task.id}>
            <Link href={`/admin/tasks?project=${task.projectId}&task=${task.id}`} prefetch={false}><b>{task.title}</b><small>{task.project}{!task.done && task.due && task.due < day ? `, due ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${task.due}T00:00:00Z`))}` : ''}</small></Link>
          </li>
        ))}
      </ul>
      {tasks.length > 5 && <p className="ds-quiet">and {tasks.length - 5} more</p>}
    </div>
  );
}

/** Who is doing what, and how far along everything is. For the site admin and Administrators only. */
export default async function TeamPage() {
  await requireAdmin();
  let progress: TeamProgress | null = null;
  try {
    progress = await teamProgress([...new Set(['Admin', ...(await listTeamUsers()).filter(user => user.active).map(user => user.name)])]);
  } catch (error) {
    console.error('The team’s progress could not be loaded:', error instanceof Error ? error.message : error);
  }
  const people = progress?.people ?? [], day = progress?.day ?? '', projects = (progress?.projects ?? []).filter(project => project.total);
  const total = (list: 'due' | 'late' | 'added' | 'finished') => people.reduce((n, person) => n + person[list].length, 0);
  return (
    <>
      <div className="admin-head tk-page-head">
        <div>
          <p className="mono">Who is doing what</p>
          <h1>Team progress</h1>
        </div>
        <TaskViews current="team" leads />
      </div>
      {!progress && <p className="admin-flash is-error" role="alert">The team’s tasks couldn’t be loaded. Try again in a moment.</p>}
      {progress && (
        <>
          <dl className="tm-sums">
            <div><dt>Due today</dt><dd>{total('due')}</dd></div>
            <div className={total('late') ? 'is-late' : ''}><dt>Late</dt><dd>{total('late')}</dd></div>
            <div><dt>Added today</dt><dd>{total('added')}</dd></div>
            <div><dt>Finished today</dt><dd>{total('finished')}</dd></div>
            <div><dt>Finished this week</dt><dd>{people.reduce((n, person) => n + person.week, 0)}</dd></div>
          </dl>
          <div className="tm-people">
            {people.map(person => {
              const seen = new Set([...person.late, ...person.due].map(task => task.id)), now = person.now.filter(task => !seen.has(task.id));
              for (const task of now) seen.add(task.id);
              const added = person.added.filter(task => !task.done && !seen.has(task.id));
              return (
                <section key={person.name} className="ds-card tm-person" aria-label={person.name || 'Nobody yet'}>
                  <header><span className="tk-avatar" aria-hidden="true">{person.name ? initials(person.name) : '?'}</span><h2>{person.name || 'Nobody yet'}</h2>{person.name && <strong>{percent(person.done, person.total)}%</strong>}</header>
                  {person.name && <Bar done={person.done} total={person.total} />}
                  <p className="ds-quiet">{!person.name ? `${plural(person.open, 'open task')} to give to someone.` : person.total ? `${person.done} of ${plural(person.total, 'task')} done. ${person.week ? `${person.week} finished this week.` : 'None finished this week.'}` : 'No tasks yet.'}</p>
                  <List title="Late" tone="late" tasks={person.late} day={day} />
                  <List title="Due today" tasks={person.due} day={day} />
                  <List title="In progress" tasks={now} day={day} />
                  <List title="Added today" tasks={added} day={day} />
                  <List title="Finished today" tone="done" tasks={person.finished} day={day} />
                  {person.total > 0 && !seen.size && !added.length && !person.finished.length && <p className="tm-calm">{person.open ? `Nothing started. ${plural(person.open, 'task')} waiting.` : 'Everything is done.'}</p>}
                </section>
              );
            })}
          </div>
          <section className="ds-card tm-projects" aria-labelledby="tm-projects">
            <h2 id="tm-projects">Projects</h2>
            <ul>
              {projects.map(project => (
                <li key={project.id}>
                  <Link href={`/admin/tasks?project=${project.id}`} prefetch={false}>
                    <b>{project.name}</b><span>{project.done} of {project.total} done{project.late ? <em>, {project.late} late</em> : null}</span><strong>{percent(project.done, project.total)}%</strong>
                    <Bar done={project.done} total={project.total} colour={project.colour} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
