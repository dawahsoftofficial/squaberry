import type { Metadata } from 'next';
import Link from 'next/link';
import OfficeApp from './OfficeApp';
import { requireAdmin } from '@/lib/auth';
import { officeState, type OfficeState } from '@/lib/office';

export const metadata: Metadata = { title: 'Squaberry Office' };

export default async function OfficePage() {
  const access = await requireAdmin('tasks');
  let state: OfficeState | null = null;
  try {
    state = await officeState(access);
  } catch (error) {
    console.error('The office could not be loaded:', error instanceof Error ? error.message : error);
  }
  if (!state) {
    return (
      <main id="main" className="office-down">
        <h1>The office is closed</h1>
        <p>The database couldn’t be reached, or the office hasn’t been set up yet (npm run db:migrate).</p>
        <Link className="btn is-accent" href="/admin/tasks">Go to Tasks</Link>
      </main>
    );
  }
  // In production nginx passes this path to the live service; in development it has its own port.
  const live = process.env.NODE_ENV === 'production' ? '/admin/office/live' : `ws://127.0.0.1:${process.env.OFFICE_PORT || 4092}`;
  return <OfficeApp state={state} live={live} />;
}
