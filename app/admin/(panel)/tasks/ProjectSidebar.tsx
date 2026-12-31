'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from 'react';
import { createProjectAction, removeProjectAction, reorderProjectsAction, setProjectOwnerAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import { projectColours } from '@/lib/task-meta';
import type { TaskProject } from '@/lib/tasks';
import { initials } from './task-ui';

// Projects down the left of the board, in the team's own order (drag a project, or use its grip on a
// touch screen or with the arrow keys), by name, or by how many tasks are open. It starts with only the
// projects that have open tasks (Active); All shows the rest. The filter, the order choice and the
// collapsed rail are remembered on this device. On phones it becomes a row of chips.

const STORAGE_KEY = 'sq-tasks-sidebar';
const SORT_KEY = 'sq-tasks-sort';
const FILTER_KEY = 'sq-tasks-show';
const filters = { active: 'Active', all: 'All' } as const;
type Filter = keyof typeof filters;
const sorts = { manual: 'My order (drag to arrange)', az: 'Name, A to Z', za: 'Name, Z to A', most: 'Most open tasks', fewest: 'Fewest open tasks' } as const;
type Sort = keyof typeof sorts;
const byName = (a: TaskProject, b: TaskProject) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });
const sorters: Record<Exclude<Sort, 'manual'>, (a: TaskProject, b: TaskProject) => number> = {
  az: byName,
  za: (a, b) => byName(b, a),
  most: (a, b) => b.open_tasks - a.open_tasks || byName(a, b),
  fewest: (a, b) => a.open_tasks - b.open_tasks || byName(a, b),
};

/** Puts `id` where `targetId` is among the projects in `showing`. Hidden ones keep their exact places. */
function moveAmong(order: number[], showing: Set<number>, id: number, targetId: number): number[] {
  const seen = order.filter(item => showing.has(item));
  const from = seen.indexOf(id);
  const to = seen.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return order;
  seen.splice(from, 1);
  seen.splice(to, 0, id);
  let next = 0;
  return order.map(item => (showing.has(item) ? seen[next++] : item));
}

export function ColourPicker({ current, name = 'colour' }: { current?: string; name?: string }) {
  return (
    <fieldset className="tk-colours">
      <legend>Colour</legend>
      {projectColours.map((colour, index) => (
        <label key={colour} style={{ '--swatch': colour } as React.CSSProperties}>
          <input type="radio" name={name} value={colour} defaultChecked={current ? current === colour : index === 0} />
          <span className="visually-hidden">Colour {index + 1}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Who looks after the project: their initials, with a plain menu over them to choose someone. */
function ProjectOwner({ project, people }: { project: TaskProject; people: string[] }) {
  const [owner, setOwner] = useState(project.owner ?? '');
  const [failed, setFailed] = useState(false);
  useEffect(() => setOwner(project.owner ?? ''), [project.owner]);
  async function choose(next: string) {
    const was = owner;
    setOwner(next);
    setFailed(false);
    try {
      await setProjectOwnerAction(project.id, next);
    } catch {
      setOwner(was);
      setFailed(true);
    }
  }
  return (
    <span className={`tk-owner${owner ? '' : ' is-empty'}`} title={failed ? 'That couldn’t be saved. Try again.' : owner ? `${owner} looks after this project` : 'Give this project to someone'} onPointerDown={event => event.stopPropagation()}>
      <span className="tk-avatar" aria-hidden="true">{owner ? initials(owner) : <AdminIcon name="assign" />}</span>
      <select value={owner} aria-label={`Who looks after ${project.name}`} onChange={event => void choose(event.target.value)}>
        <option value="">Nobody yet</option>
        {(owner && !people.includes(owner) ? [owner, ...people] : people).map(person => <option key={person} value={person}>{person}</option>)}
      </select>
    </span>
  );
}

export default function ProjectSidebar({ projects, currentId, people }: { projects: TaskProject[]; currentId: number | null; people: string[] }) {
  const [collapsed, setCollapsed] = useState(false);
  const [adding, setAdding] = useState(projects.length === 0);
  const [deleting, setDeleting] = useState<{ id: number; state: 'asking' | 'busy' | 'failed' } | null>(null);
  const router = useRouter();
  const [sort, setSort] = useState<Sort>('manual');
  const [filter, setFilter] = useState<Filter>('active');
  const allButton = useRef<HTMLButtonElement>(null);
  const [ids, setIds] = useState(projects.map(project => project.id));
  const [dragging, setDragging] = useState<number | null>(null);
  const [saving, startTransition] = useTransition();
  const items = useRef(new Map<number, HTMLElement>());
  const before = useRef<Map<number, DOMRect> | null>(null);
  const moved = useRef(false);
  const idsNow = useRef(ids);
  idsNow.current = ids;

  const known = new Map(projects.map(project => [project.id, project]));
  const manual = [...ids.flatMap(id => known.get(id) ?? []), ...projects.filter(project => !ids.includes(project.id))];
  const sorted = sort === 'manual' ? manual : [...projects].sort(sorters[sort]);
  // Never hidden: the open project (its last task may just have been finished), “No project”, and a new
  // project waiting for its first task.
  const isActive = (project: TaskProject) => project.open_tasks > 0 || project.id === currentId || Boolean(project.is_inbox) || (project.is_new && project.total_tasks === 0) || project.id === dragging;
  const shown = filter === 'all' ? sorted : sorted.filter(isActive);
  const hidden = projects.length - shown.length;
  const shownOrder = shown.map(project => project.id).join();

  // Before paint, because opening another project builds this list again.
  useLayoutEffect(() => {
    if (localStorage.getItem(FILTER_KEY) === 'all') setFilter('all');
    setCollapsed(localStorage.getItem(STORAGE_KEY) === 'collapsed');
    const saved = localStorage.getItem(SORT_KEY);
    if (saved && saved in sorts) setSort(saved as Sort);
  }, []);
  // The server's order replaces this one when it changes, but not mid-drag or before a new order is saved.
  useEffect(() => { if (dragging === null && !saving) setIds(projects.map(project => project.id)); }, [projects]); // eslint-disable-line react-hooks/exhaustive-deps

  // Glide projects to their new places (as the board's columns do), except under reduced motion.
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    items.current.forEach((element, id) => {
      const was = old.get(id);
      if (!was) return;
      const now = element.getBoundingClientRect();
      const x = was.left - now.left;
      const y = was.top - now.top;
      if (Math.abs(x) + Math.abs(y) < 1) return;
      element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.22,1,.36,1)' });
    });
  }, [shownOrder]);
  const notePlaces = () => { before.current = new Map([...items.current].map(([id, element]) => [id, element.getBoundingClientRect()])); };

  function changeSort(next: Sort) {
    notePlaces();
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  }

  function changeFilter(next: Filter) {
    notePlaces();
    setFilter(next);
    localStorage.setItem(FILTER_KEY, next);
  }

  /** Puts project `id` where `targetId` is now; the ones between shift along. */
  function place(id: number, targetId: number) {
    const list = manual.map(project => project.id);
    const current = idsNow.current.length === list.length ? idsNow.current : list;
    const next = moveAmong(current, new Set(shown.map(project => project.id)), id, targetId);
    if (next === current) return;
    notePlaces();
    idsNow.current = next;
    setIds(next);
  }

  function saveOrder() {
    const next = idsNow.current;
    if (next.join() !== projects.map(project => project.id).join()) startTransition(() => reorderProjectsAction(next));
  }

  // Dragging uses pointer events, so it works with a mouse (anywhere on the project) and by touch (on
  // the grip). A small movement is needed first, so clicks still open the project.
  function pointerDown(event: ReactPointerEvent<HTMLElement>, id: number) {
    if (sort !== 'manual' || event.button !== 0) return;
    if (event.pointerType !== 'mouse' && !(event.target as HTMLElement).closest('.tk-project-grip')) return;
    const start = { x: event.clientX, y: event.clientY };
    const panel = event.currentTarget.closest<HTMLElement>('.tk-sidebar');
    let active = false;
    let lastSwap: number | null = null;
    moved.current = false;

    const move = (now: PointerEvent) => {
      if (now.pointerId !== event.pointerId) return;
      if (!active) {
        if (Math.hypot(now.clientX - start.x, now.clientY - start.y) < 6) return;
        active = true;
        moved.current = true;
        setDragging(id);
      }
      now.preventDefault();
      const box = panel?.getBoundingClientRect();
      if (panel && box) {
        if (now.clientY < box.top + 40) panel.scrollBy(0, -10);
        else if (now.clientY > box.bottom - 40) panel.scrollBy(0, 10);
      }
      const over = document.elementFromPoint(now.clientX, now.clientY)?.closest<HTMLElement>('[data-project]');
      const overId = Number(over?.dataset.project);
      // Ignore the one it just swapped with until the pointer is back over the dragged project, so the
      // two don't flick back and forth while they glide past each other.
      if (overId === id) { lastSwap = null; return; }
      if (!overId || overId === lastSwap) return;
      lastSwap = overId;
      place(id, overId);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!active) return;
      setDragging(null);
      saveOrder();
      window.setTimeout(() => { moved.current = false; }, 0); // after the click that follows a drag
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  async function remove(id: number) {
    setDeleting({ id, state: 'busy' });
    try {
      await removeProjectAction(id);
    } catch {
      setDeleting({ id, state: 'failed' });
      return;
    }
    setDeleting(null);
    if (id === currentId) router.push('/admin/tasks?done=project_deleted'); // its board has gone
    else router.refresh();
  }

  function nudge(id: number, step: -1 | 1) {
    const list = shown.map(project => project.id);
    const target = list[list.indexOf(id) + step];
    if (target === undefined) return;
    place(id, target);
    saveOrder();
  }

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(STORAGE_KEY, next ? 'collapsed' : 'open');
    if (next) setAdding(false);
  }

  return (
    <aside className={`tk-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Projects">
      <div className="tk-sidebar-head">
        {!collapsed && <h2>Projects</h2>}
        <button type="button" className="tk-icon-button tk-collapse" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Show projects' : 'Hide projects'} title={collapsed ? 'Show projects' : 'Hide projects'}>
          <AdminIcon name={collapsed ? 'panelOpen' : 'panelClose'} />
        </button>
      </div>

      {projects.length > 1 && (
        <label className="tk-sort">
          <span className="visually-hidden">Sort projects</span>
          <select value={sort} onChange={event => changeSort(event.target.value as Sort)} title="Sort projects">
            {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      )}

      {projects.length > 1 && (
        <div className="tk-show" role="group" aria-label="Which projects to show">
          {(Object.keys(filters) as Filter[]).map(value => (
            <button key={value} ref={value === 'all' ? allButton : undefined} type="button" aria-pressed={filter === value} title={value === 'active' ? 'Only projects with open tasks' : 'Every project'} onClick={() => changeFilter(value)}>{filters[value]}</button>
          ))}
        </div>
      )}

      <ul className={`tk-project-list${sort === 'manual' ? ' is-manual' : ''}${dragging !== null ? ' is-dragging' : ''}`}>
        {shown.map(project => (
          <li
            key={project.id}
            ref={element => { if (element) items.current.set(project.id, element); else items.current.delete(project.id); }}
            data-project={project.id}
            data-dragging={dragging === project.id ? '' : undefined}
            onPointerDown={event => pointerDown(event, project.id)}
            onClickCapture={event => { if (moved.current) { event.preventDefault(); event.stopPropagation(); } }}
          >
            <Link
              href={`/admin/tasks?project=${project.id}`}
              draggable={false}
              aria-current={project.id === currentId ? 'page' : undefined}
              style={{ '--swatch': project.colour } as React.CSSProperties}
              title={collapsed ? `${project.name} (${project.open_tasks} open)` : project.name}
              aria-label={collapsed ? `${project.name}, ${project.open_tasks} open` : undefined}
            >
              <i aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</i>
              <span>{project.name}</span>
              <b title={`${project.open_tasks} open`}>{project.open_tasks}</b>
            </Link>
            {sort === 'manual' && projects.length > 1 && (
              <button
                type="button"
                className="tk-project-grip"
                aria-label={`Move ${project.name}: arrow keys, or drag`}
                title="Drag to move"
                onKeyDown={event => {
                  const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : 0;
                  if (step) { event.preventDefault(); nudge(project.id, step); }
                }}
              ><AdminIcon name="grip" /></button>
            )}
            {!project.is_inbox && !collapsed && <ProjectOwner project={project} people={people} />}
            {!collapsed && !project.is_inbox && (
              <button
                type="button"
                className="tk-icon-button tk-project-delete"
                aria-label={`Delete ${project.name}…`}
                aria-expanded={deleting?.id === project.id}
                title="Delete project"
                onPointerDown={event => event.stopPropagation()}
                onClick={() => setDeleting(deleting?.id === project.id ? null : { id: project.id, state: 'asking' })}
              ><AdminIcon name="trash" /></button>
            )}
            {!collapsed && deleting?.id === project.id && (
              <div className="tk-project-confirm" role="group" aria-label={`Delete ${project.name}`} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape' && deleting.state !== 'busy') setDeleting(null); }}>
                <p>{deleting.state === 'failed' ? 'It couldn’t be deleted. Try again?' : project.total_tasks === 0 ? `Delete “${project.name}”? It has no tasks.` : `Delete “${project.name}” with its ${project.total_tasks} ${project.total_tasks === 1 ? 'task' : 'tasks'}? The tasks go for good. Files and notes wait in the drive’s bin for 30 days.`}</p>
                <div>
                  <button type="button" className="tk-confirm-delete" disabled={deleting.state === 'busy'} onClick={() => void remove(project.id)}>{deleting.state === 'busy' ? 'Deleting…' : 'Delete'}</button>
                  <button type="button" className="tk-text-button" autoFocus disabled={deleting.state === 'busy'} onClick={() => setDeleting(null)}>Cancel</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {hidden > 0 && (
        <button type="button" className="tk-show-all" aria-label={`${hidden} with no open tasks. Show all`} title={collapsed ? `${hidden} with no open tasks. Show all` : undefined} onClick={() => { changeFilter('all'); allButton.current?.focus({ preventScroll: true }); }}>
          <span>{hidden} with no open tasks. <u>Show all</u></span>
          <b aria-hidden="true">+{hidden}</b>
        </button>
      )}

      {collapsed ? (
        <button type="button" className="tk-icon-button tk-rail-add" aria-label="New project" title="New project" onClick={() => { toggle(); setAdding(true); }}><AdminIcon name="plus" /></button>
      ) : adding ? (
        <form action={createProjectAction} className="tk-form tk-new-project">
          <div className="field">
            <label htmlFor="project-name">New project</label>
            <input id="project-name" name="name" required maxLength={80} placeholder="e.g. Website relaunch" autoFocus={projects.length > 0} onKeyDown={event => { if (event.key === 'Escape') setAdding(false); }} />
          </div>
          <ColourPicker />
          <div className="tk-add-actions">
            <button type="submit" className="button is-small">Create</button>
            {projects.length > 0 && <button type="button" className="tk-text-button" onClick={() => setAdding(false)}>Cancel</button>}
          </div>
        </form>
      ) : (
        <button type="button" className="tk-sidebar-add" onClick={() => setAdding(true)}><AdminIcon name="plus" /> New project</button>
      )}
    </aside>
  );
}
