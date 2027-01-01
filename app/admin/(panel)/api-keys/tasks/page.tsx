import type { Metadata } from 'next';
import Link from 'next/link';
import { DbError } from '../../onboarding-ui';
import { ImportLinkList } from '../../tasks/ImportLink';
import ApiTabs from '../ApiTabs';
import { requireAdmin } from '@/lib/auth';
import { listImportLinks, type ImportListItem } from '@/lib/task-import';

export const metadata: Metadata = { title: 'Task import' };

export default async function TaskImportPage() {
  await requireAdmin('api_keys');
  let projects: ImportListItem[] | null = null;
  try {
    projects = await listImportLinks();
  } catch (error) {
    console.error('Import links could not be loaded:', error instanceof Error ? error.message : error);
  }
  return (
    <>
      <ApiTabs current="tasks" />
      <div className="admin-head">
        <div>
          <p className="mono">From an AI thread to a project’s board</p>
          <h1>Task import</h1>
        </div>
      </div>
      <p className="im-lead">Each project has its own private link. Give it to the AI thread that did the work: it reads the instructions there, then adds the finished tasks with their hours. They show on the project’s board and in <Link href="/admin/reports">Reports</Link>.</p>
      {projects ? <ImportLinkList projects={projects} /> : <DbError />}
    </>
  );
}
