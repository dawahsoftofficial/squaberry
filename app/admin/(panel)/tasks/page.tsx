import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import EmailTask from './EmailTask';
import { SpeakLink } from './LinkTools';
import SignOff from './SignOff';
import TasksApp from './TasksApp';
import TaskViews from './TaskViews';
import { actorName, hasFullAccess, requireAdmin } from '@/lib/auth';
import { listTeamUsers } from '@/lib/data';
import { emailTroubles, tasksEmail } from '@/lib/email-tasks';
import { watchState } from '@/lib/email-watch';
import { taskAiReady } from '@/lib/task-ai';
import { transcribeReady } from '@/lib/task-voice';
import { ensureColumns, listTaskColumns, listTaskProjects, listTasks, type Task, type TaskColumn, type TaskProject } from '@/lib/tasks';

export const metadata: Metadata = { title: 'Tasks' };

type Props = { searchParams: Promise<{ project?: string; task?: string; done?: string; error?: string }> };

export default async function TasksPage({ searchParams }: Props) {
  const access = await requireAdmin('tasks');
  const params = await searchParams;
  let projects: TaskProject[] = [];
  let columns: TaskColumn[] = [];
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
  const project = projects.find(item => String(item.id) === params.project) ?? null;
  // With no project asked for, open the first with open tasks. The address then names it, so finishing
  // its last task doesn't swap the board for another one.
  const start = projects.find(item => item.open_tasks > 0) ?? projects[0];
  if (!project && start) {
    const query = new URLSearchParams({ project: String(start.id) });
    if (params.done) query.set('done', String(params.done));
    if (params.error) query.set('error', String(params.error));
    redirect(`/admin/tasks?${query}`);
  }
  if (project) {
    try {
      await ensureColumns(project.id);
      [columns, tasks] = await Promise.all([listTaskColumns(project.id), listTasks(project.id)]);
    } catch (error) {
      failed = true;
      console.error('The board could not be loaded:', error instanceof Error ? error.message : error);
    }
  }

  // Emails forwarded here become tasks. Those who run the site also see whether that's working.
  const email = tasksEmail();
  const emailTrouble = email && hasFullAccess(access) ? { ...watchState(), ignored: await emailTroubles().catch(() => null) } : null;

  return (
    <>
      <div className="admin-head tk-page-head">
        <div>
          <p className="mono">Daily work, by project</p>
          <h1>Tasks</h1>
        </div>
        <div className="tk-head-tools">
          <TaskViews current="board" leads={hasFullAccess(access)} />
          <SignOff leads={hasFullAccess(access)} team={access.kind === 'admin'} />
          <SpeakLink />
          {email && <EmailTask address={email} status={emailTrouble} />}
        </div>
      </div>
      {failed && <p className="admin-flash is-error" role="alert">The database couldn’t be reached. Check the DB_* settings and try again.</p>}
      {params.done === 'project_deleted' && <p className="admin-flash" role="status">Project and tasks deleted. Its files and notes are in the drive’s bin for 30 days.</p>}
      {params.error === 'confirm' && <p className="admin-flash is-error" role="alert">Tick the box to confirm before deleting the project.</p>}
      {params.error === 'name' && <p className="admin-flash is-error" role="alert">Give the project a name.</p>}
      <TasksApp key={project?.id ?? 0} projects={projects} project={project} initialColumns={columns} initialTasks={tasks} people={[...new Set(people)]} me={await actorName(access)} openTaskId={tasks.some(task => String(task.id) === params.task) ? Number(params.task) : null} aiReady={taskAiReady()} voiceReady={transcribeReady()} leads={hasFullAccess(access)} team={access.kind === 'admin'} />
    </>
  );
}
