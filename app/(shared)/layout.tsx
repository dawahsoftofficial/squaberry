import type { Metadata } from 'next';
import '../admin/admin-base.css';
import '../admin/tasks.css';
import './shared.css';

// Pages opened from a private link, without signing in: a client's project board (/project/<token>) and
// the team's "speak a task" page (/speak/<token>). They stand apart from the site, without its header or
// footer, and use the admin's task styles.

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SharedLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin shared">{children}</div>;
}
