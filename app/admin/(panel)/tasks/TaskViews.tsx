import Link from 'next/link';
import AdminIcon from '../AdminIcon';

/** Board, Timeline and, for the site admin and Administrators, Team. The office has its own tabs for these. */
export default function TaskViews({ current, leads }: { current: 'board' | 'timeline' | 'team'; leads: boolean }) {
  const views = [['board', '/admin/tasks', 'Board', 'queries'], ['timeline', '/admin/tasks/timeline', 'Timeline', 'timeline'], ...(leads ? [['team', '/admin/tasks/team', 'Team', 'users']] : [])] as ['board' | 'timeline' | 'team', string, string, 'queries' | 'timeline' | 'users'][];
  return (
    <nav className="tk-views" aria-label="Ways to see the tasks">
      {views.map(([key, href, label, icon]) => <Link key={key} href={href} aria-current={key === current ? 'page' : undefined}><AdminIcon name={icon} /> {label}</Link>)}
    </nav>
  );
}
