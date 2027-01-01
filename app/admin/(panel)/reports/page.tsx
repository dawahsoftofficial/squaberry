import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import { DbError } from '../onboarding-ui';
import WorkReport, { type Range } from './WorkReport';
import { requireAdmin } from '@/lib/auth';
import { isDay } from '@/lib/task-meta';
import { londonDay } from '@/lib/visits';
import { listReportProjects, reportTasks, type ReportProject, type ReportTask } from '@/lib/work-report';

export const metadata: Metadata = { title: 'Reports' };

type Query = { project?: string; range?: string; from?: string; to?: string };

/** The days asked for, in London. The last 30 if nothing (or nothing sensible) is. */
function rangeOf({ range, from, to }: Query, today: string): Range {
  if (isDay(from) && isDay(to) && from <= to) return { key: 'days', from, to };
  const [year, month] = today.split('-').map(Number);
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  if (range === 'month') return { key: 'month', from: `${today.slice(0, 7)}-01`, to: today };
  if (range === 'last') return { key: 'last', from: day(Date.UTC(year, month - 2, 1)), to: day(Date.UTC(year, month - 1, 0)) };
  return { key: range === 'all' ? 'all' : '30', from: day(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000), to: today };
}

/** What was finished on a project, to send to the client or bill from. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireAdmin('reports');
  const query = await searchParams;
  const today = londonDay();
  const range = rangeOf(query, today);
  let projects: ReportProject[] = [];
  let project: ReportProject | undefined;
  let tasks: ReportTask[] = [];
  let failed = false;
  try {
    projects = await listReportProjects();
    project = projects.find(item => String(item.id) === query.project) ?? projects.find(item => item.finished > 0) ?? projects[0];
    if (project) tasks = await reportTasks(project.id, range.key === 'all' ? null : range);
  } catch (error) {
    failed = true;
    console.error('The report could not be loaded:', error instanceof Error ? error.message : error);
  }
  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">Finished work, for the client</p>
          <h1>Reports</h1>
        </div>
        <Link className="ds-copy" href="/admin/tasks/reports"><AdminIcon name="signoff" /> Sign-off reports</Link>
      </div>
      {failed && <DbError />}
      {!failed && !project && <div className="ds-card ds-empty"><p>There are no projects yet. <Link href="/admin/tasks">Make one in Tasks</Link>.</p></div>}
      {!failed && project && <WorkReport key={`${project.id}-${range.key}-${range.from}-${range.to}`} projects={projects} project={project} range={range} tasks={tasks} today={today} />}
    </>
  );
}
