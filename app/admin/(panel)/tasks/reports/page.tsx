import type { Metadata } from 'next';
import Link from 'next/link';
import SignOff from '../SignOff';
import { longDay, SignoffCounts, SignoffLists } from '../SignoffReport';
import { actorName, hasFullAccess, requireAdmin } from '@/lib/auth';
import { listSignoffs, type Signoff } from '@/lib/signoff';

export const metadata: Metadata = { title: 'Sign-off reports' };

/** Everyone's reports for the site admin and Administrators; only your own for anyone else. */
export default async function ReportsPage() {
  const access = await requireAdmin('tasks');
  const leads = hasFullAccess(access);
  let reports: Signoff[] = [];
  let failed = false;
  try {
    reports = await listSignoffs(leads ? null : await actorName(access), 60);
  } catch (error) {
    failed = true;
    console.error('Sign-off reports could not be loaded:', error instanceof Error ? error.message : error);
  }
  const days = [...new Set(reports.map(report => report.day))];
  return (
    <>
      <p className="admin-back"><Link href="/admin/tasks">← Tasks</Link></p>
      <div className="admin-head tk-page-head">
        <div>
          <p className="mono">{leads ? 'The whole team’s days' : 'Your days'}</p>
          <h1>Sign-off reports</h1>
        </div>
        <SignOff leads={leads} team={access.kind === 'admin'} />
      </div>
      {failed && <p className="admin-flash is-error" role="alert">The reports couldn’t be loaded. Try again in a moment.</p>}
      {!failed && !reports.length && <div className="ds-card ds-empty"><p>No reports yet. Press Sign off at the end of the day to make the first one.</p></div>}
      {days.map(day => (
        <section key={day} className="so-day" aria-labelledby={`day-${day}`}>
          <h2 id={`day-${day}`}>{longDay(day)}</h2>
          {reports.filter(report => report.day === day).map(report => (
            <details key={report.id} className="ds-card so-report" id={`report-${report.id}`} open={day === days[0]}>
              <summary>
                <strong>{report.scope === 'team' ? `Whole team, by ${report.author}` : report.author}</strong>
                <span>{report.facts.done.length} done · {report.facts.doing.length} in progress{report.facts.due.length ? ` · ${report.facts.due.length} due, not done` : ''}</span>
              </summary>
              <SignoffCounts facts={report.facts} />
              <p className="so-summary">{report.summary}</p>
              <SignoffLists facts={report.facts} />
            </details>
          ))}
        </section>
      ))}
    </>
  );
}
