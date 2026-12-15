import type { Metadata } from 'next';
import Link from 'next/link';
import { createProjectAction, deleteProjectAction, saveProjectAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import TaskBoard from './TaskBoard';
import { requireAdmin } from '@/lib/auth';
import { listTeamUsers } from '@/lib/data';
import { projectColours } from '@/lib/task-meta';
import { listTaskProjects, listTasks, type Task, type TaskProject } from '@/lib/tasks';

export const metadata: Metadata = { title: 'Tasks' };

type Props = { searchParams: Promise<{ project?: string; done?: string; error?: string }> };

function ColourPicker({ current }: { current?: string }) {
  return (
    <fieldset className="tk-colours">
      <legend>Colour</legend>
      {projectColours.map((colour, index) => (
        <label key={colour} style={{ '--swatch': colour } as React.CSSProperties}>
          <input type="radio" name="colour" value={colour} defaultChecked={current ? current === colour : index === 0} />
          <span className="visually-hidden">Colour {index + 1}</span>
        </label>
      ))}
    </fieldset>
  );
}

function NewProject({ open }: { open?: boolean }) {
  return (
    <form action={createProjectAction} className="tk-form">
      <div className="field">
        <label htmlFor="project-name">Project name</label>
        <input id="project-name" name="name" required maxLength={80} placeholder="e.g. Amanah AI launch" autoFocus={open} />
      </div>
      <ColourPicker />
      <button type="submit" className="button is-small">Create project <span className="arrow" aria-hidden="true">+</span></button>
    </form>
  );
}

export default async function TasksPage({ searchParams }: Props) {
  await requireAdmin('tasks');
  const params = await searchParams;
  let projects: TaskProject[] = [];
  let tasks: Task[] = [];
  let people: string[] = ['Admin'];
  let failed = false;
  try {
    projects = await listTaskProjects();
    people = ['Admin', ...(await listTeamUsers()).filter(user => user.active).map(user => user.name)];
  } catch (error) {
    failed = true;
    console.error('Tasks could not be loaded:', error instanceof Error ? error.message : error);
  }
  const project = projects.find(item => String(item.id) === params.project) ?? projects[0] ?? null;
  if (project) tasks = await listTasks(project.id).catch(() => []);

  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">Daily work, by project</p>
          <h1>Tasks</h1>
        </div>
      </div>
      {failed && <p className="admin-flash is-error" role="alert">The database couldn’t be reached. Check the DB_* settings and try again.</p>}
      {params.done === 'project_deleted' && <p className="admin-flash" role="status">Project deleted, with its tasks.</p>}
      {params.error === 'confirm' && <p className="admin-flash is-error" role="alert">Tick the box to confirm before deleting the project.</p>}

      {project ? (
        <>
          <div className="tk-bar">
            <nav className="tk-projects" aria-label="Projects">
              {projects.map(item => (
                <Link key={item.id} href={`/admin/tasks?project=${item.id}`} aria-current={item.id === project.id ? 'page' : undefined} style={{ '--swatch': item.colour } as React.CSSProperties}>
                  <i aria-hidden="true" />{item.name}<b>{item.open_tasks}</b>
                </Link>
              ))}
            </nav>
            <div className="tk-bar-actions">
              <details className="tk-menu">
                <summary className="admin-button is-small">+ New project</summary>
                <div className="tk-pop"><NewProject open /></div>
              </details>
              <details className="tk-menu">
                <summary className="ob-icon-button" aria-label={`${project.name} settings`} title="Project settings"><AdminIcon name="settings" /></summary>
                <div className="tk-pop">
                  <form action={saveProjectAction} className="tk-form">
                    <input type="hidden" name="id" value={project.id} />
                    <div className="field">
                      <label htmlFor="rename">Project name</label>
                      <input id="rename" name="name" required maxLength={80} defaultValue={project.name} />
                    </div>
                    <ColourPicker current={project.colour} />
                    <button type="submit" className="button is-small">Save <span className="arrow" aria-hidden="true">✓</span></button>
                  </form>
                  <form action={deleteProjectAction} className="tk-form tk-danger">
                    <input type="hidden" name="id" value={project.id} />
                    <label className="ob-check"><input type="checkbox" name="confirm" value="yes" required /> Delete this project and its {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</label>
                    <button type="submit" className="admin-button is-small is-danger">Delete project</button>
                  </form>
                </div>
              </details>
            </div>
          </div>
          <TaskBoard key={project.id} projectId={project.id} colour={project.colour} initialTasks={tasks} people={people} />
        </>
      ) : (
        !failed && (
          <section className="tk-empty">
            <AdminIcon name="tasks" />
            <h2>Start your first project</h2>
            <p>Each project gets a board with To do, In progress and Done. Add the day’s tasks and drag them across as you go.</p>
            <NewProject />
          </section>
        )
      )}
    </>
  );
}
