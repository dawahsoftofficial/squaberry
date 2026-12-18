'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { createProjectAction, reorderProjectsAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import { projectColours } from '@/lib/task-meta';
import type { TaskProject } from '@/lib/tasks';

// Projects down the left of the board. It collapses to a slim rail (remembered on this device), and
// projects can be dragged into a new order. On phones it becomes a row of chips above the board.

const STORAGE_KEY = 'sq-tasks-sidebar';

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

export default function ProjectSidebar({ projects, currentId }: { projects: TaskProject[]; currentId: number | null }) {
  const [collapsed, setCollapsed] = useState(false);
  const [adding, setAdding] = useState(projects.length === 0);
  const [order, setOrder] = useState(projects);
  const [dragging, setDragging] = useState<number | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => { setCollapsed(localStorage.getItem(STORAGE_KEY) === 'collapsed'); }, []);
  useEffect(() => { if (dragging === null) setOrder(projects); }, [projects, dragging]);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(STORAGE_KEY, next ? 'collapsed' : 'open');
    if (next) setAdding(false);
  }

  function dragOver(targetId: number) {
    if (dragging === null || dragging === targetId) return;
    setOrder(current => {
      const from = current.findIndex(item => item.id === dragging);
      const to = current.findIndex(item => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function dragEnd() {
    if (dragging === null) return;
    setDragging(null);
    const ids = order.map(item => item.id);
    if (ids.join() !== projects.map(item => item.id).join()) startTransition(() => reorderProjectsAction(ids));
  }

  return (
    <aside className={`tk-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Projects">
      <div className="tk-sidebar-head">
        {!collapsed && <h2>Projects</h2>}
        <button type="button" className="tk-icon-button tk-collapse" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Show projects' : 'Hide projects'} title={collapsed ? 'Show projects' : 'Hide projects'}>
          <AdminIcon name={collapsed ? 'panelOpen' : 'panelClose'} />
        </button>
      </div>

      <ul className="tk-project-list">
        {order.map(project => (
          <li
            key={project.id}
            draggable={!collapsed}
            data-dragging={dragging === project.id ? '' : undefined}
            onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', `project-${project.id}`); setDragging(project.id); }}
            onDragOver={event => { if (dragging !== null) { event.preventDefault(); dragOver(project.id); } }}
            onDrop={event => event.preventDefault()}
            onDragEnd={dragEnd}
          >
            <Link
              href={`/admin/tasks?project=${project.id}`}
              aria-current={project.id === currentId ? 'page' : undefined}
              style={{ '--swatch': project.colour } as React.CSSProperties}
              title={collapsed ? `${project.name} (${project.open_tasks} open)` : undefined}
              aria-label={collapsed ? `${project.name}, ${project.open_tasks} open` : undefined}
            >
              <i aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</i>
              <span>{project.name}</span>
              <b>{project.open_tasks}</b>
            </Link>
          </li>
        ))}
      </ul>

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
