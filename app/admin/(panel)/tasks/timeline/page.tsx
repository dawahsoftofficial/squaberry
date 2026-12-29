import type { Metadata } from 'next';
import TaskViews from '../TaskViews';
import Timeline from './Timeline';
import { hasFullAccess, requireAdmin } from '@/lib/auth';
import { listTeamUsers } from '@/lib/data';
import { listPlan, type PlanTask } from '@/lib/task-plan';
import { londonDay } from '@/lib/visits';

export const metadata: Metadata = { title: 'Timeline' };

export default async function TimelinePage() {
  const access = await requireAdmin('tasks');
  let tasks: PlanTask[] = [];
  let people: string[] = [];
  let failed = false;
  try {
    [tasks, people] = await Promise.all([listPlan(), listTeamUsers().then(users => ['Admin', ...users.filter(user => user.active).map(user => user.name)])]);
  } catch (error) {
    failed = true;
    console.error('The timeline could not be loaded:', error instanceof Error ? error.message : error);
  }
  return (
    <>
      <div className="admin-head tk-page-head">
        <div>
          <p className="mono">Who has what, and until when</p>
          <h1>Timeline</h1>
        </div>
        <TaskViews current="timeline" leads={hasFullAccess(access)} />
      </div>
      {failed ? <p className="admin-flash is-error" role="alert">The tasks couldn’t be loaded. Try again in a moment.</p> : <Timeline tasks={tasks} people={[...new Set(people)]} today={londonDay()} />}
    </>
  );
}
