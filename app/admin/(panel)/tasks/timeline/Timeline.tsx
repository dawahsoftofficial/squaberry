'use client';

import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import AdminIcon from '../../AdminIcon';
import { initials } from '../task-ui';
import type { PlanTask } from '@/lib/task-plan';

// A Gantt chart of every board: a row for each task, under the person who has it. A bar runs from the day the
// task was added to the day it's due (or was finished). To change anything, press the task: it opens on its board.

const DAY = 864e5;
const BACK = 42; // the furthest back it goes, in days; older bars start at the edge
const AHEAD = 120;
const number = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const show = (n: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(n * DAY);
const short = (day: string) => show(number(day), { day: 'numeric', month: 'short' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Timeline({ tasks, people, today }: { tasks: PlanTask[]; people: string[]; today: string }) {
  const [person, setPerson] = useState<string | null>(null);
  const [project, setProject] = useState(0);
  const [finished, setFinished] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const now = number(today);

  const projects = [...new Map(tasks.map(task => [task.projectId, task.project]))].sort((a, b) => a[1].localeCompare(b[1], 'en'));
  // The whole team, then anyone else who still has tasks, then the tasks nobody has.
  const names = useMemo(() => [...new Set([...people, ...tasks.flatMap(task => task.assignee || [])]), ''], [people, tasks]);
  const shown = tasks.filter(task => (finished || !task.done) && (!project || task.projectId === project) && (person === null || task.assignee === person));
  const groups = names.filter(name => person === null || name === person).map(name => ({ name, rows: shown.filter(task => task.assignee === name) })).filter(group => group.rows.length || (group.name && !project));

  const start = Math.max(now - BACK, Math.min(now - 7, ...shown.map(task => number(task.added)))), end = Math.min(now + AHEAD, Math.max(now + 21, ...shown.map(task => (task.due ? number(task.due) + 3 : 0))));
  const days = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const months = days.filter((n, i) => i === 0 || show(n, { day: 'numeric' }) === '1');

  // Opens a week back, or less where there isn't room, so today is always in view.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const style = getComputedStyle(box), width = parseFloat(style.getPropertyValue('--day')), room = (box.clientWidth - parseFloat(style.getPropertyValue('--name'))) / width;
    box.scrollLeft = Math.max(0, (now - start - Math.min(7, Math.floor(room / 2))) * width);
  }, [now, start]);

  function bar(task: PlanTask) {
    const from = Math.max(start, number(task.added)), until = task.finished ? number(task.finished) : task.due ? number(task.due) : now, late = !task.done && Boolean(task.due) && number(task.due) < now;
    const first = Math.max(start, Math.min(from, until)), last = Math.min(end, Math.max(until, first));
    const kind = task.done ? 'is-done' : task.started ? 'is-started' : 'is-waiting';
    const note = task.finished ? `Finished ${short(task.finished)}` : late ? `${plural(now - number(task.due), 'day')} late` : task.due === today ? 'Due today' : task.due ? `Due ${short(task.due)}` : 'No due date';
    const place = (a: number, b: number) => ({ '--from': a - start, '--span': b - a + 1 }) as CSSProperties;
    return (
      <>
        <span className={`tl-bar ${kind}${!task.due && !task.done ? ' is-open' : ''}`} style={{ ...place(first, last), '--colour': task.colour } as CSSProperties} />
        {late && <span className="tl-bar is-late" style={place(last + 1, now)} />}
        <span className={`tl-note${late ? ' is-late' : ''}`} style={{ '--at': (late ? now : last) - start + 1 } as CSSProperties}>{note}</span>
      </>
    );
  }

  return (
    <>
      <div className="tl-tools">
        <label className={`tk-person${person === null ? '' : ' is-on'}`}>
          <AdminIcon name="user" /><span className="visually-hidden">Show tasks for</span>
          <select value={person === null ? 'all' : `p:${person}`} onChange={event => setPerson(event.target.value === 'all' ? null : event.target.value.slice(2))}>
            <option value="all">Everyone</option>
            {names.map(name => <option key={name} value={`p:${name}`}>{name || 'Nobody yet'}</option>)}
          </select>
        </label>
        <label className={`tk-person${project ? ' is-on' : ''}`}>
          <AdminIcon name="folder" /><span className="visually-hidden">Show one project</span>
          <select value={project} onChange={event => setProject(Number(event.target.value))}>
            <option value={0}>All projects</option>
            {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="ob-check tl-check"><input type="checkbox" checked={finished} onChange={event => setFinished(event.target.checked)} /> Finished in the last two weeks</label>
        <ul className="tl-key" aria-label="Colours">
          <li><i className="is-waiting" />To do</li><li><i className="is-started" />In progress</li><li><i className="is-late" />Late</li>
        </ul>
      </div>

      <div className="tl" ref={scroller} role="region" aria-label="Timeline, scrolls sideways" tabIndex={0} style={{ '--days': days.length, '--today': now - start } as CSSProperties}>
        <div className="tl-in">
          <div className="tl-head" aria-hidden="true">
            <span className="tl-name" />
            <div className="tl-scale">
              {months.map((n, i) => <b key={n} style={{ '--at': n - start, '--span': (months[i + 1] ?? end + 1) - n } as CSSProperties}><span>{show(n, { month: 'long' })}</span></b>)}
              {days.map(n => <i key={n} className={n === now ? 'is-today' : ''} style={{ '--at': n - start } as CSSProperties}><small>{show(n, { weekday: 'narrow' })}</small>{show(n, { day: 'numeric' })}</i>)}
            </div>
          </div>
          {days.filter(n => [0, 6].includes(new Date(n * DAY).getUTCDay())).map(n => <span key={n} className="tl-off" style={{ '--at': n - start } as CSSProperties} aria-hidden="true" />)}
          <span className="tl-today" aria-hidden="true" />

          {groups.map(({ name, rows }) => {
            const open = rows.filter(task => !task.done), late = open.filter(task => task.due && task.due < today).length;
            return (
              <section key={name} className="tl-group" aria-label={name || 'Nobody yet'}>
                <h2>
                  <span className="tl-name"><span className="tk-avatar" aria-hidden="true">{name ? initials(name) : '?'}</span><span><b>{name || 'Nobody yet'}</b><small>{open.length ? `${open.length} open` : 'Nothing open'}{late ? <em>, {late} late</em> : null}</small></span></span>
                </h2>
                <ul>
                  {rows.map(task => (
                    <li key={task.id}>
                      <Link href={`/admin/tasks?project=${task.projectId}&task=${task.id}`} prefetch={false} title={`${task.title}\n${task.project}${task.under ? `, under “${task.under}”` : ''}\n${task.column}. Added ${short(task.added)}`}>
                        <span className="tl-name"><i style={{ background: task.colour }} aria-hidden="true" /><span><b>{task.title}</b><small>{task.project}</small></span></span>
                        <span className="tl-track">{bar(task)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {!groups.length && <p className="tl-none">No open tasks here.</p>}
        </div>
      </div>
    </>
  );
}
