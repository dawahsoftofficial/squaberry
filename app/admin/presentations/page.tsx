import type { Metadata } from 'next';
import '../admin-base.css';
import '../admin.css';
import { logout } from '../actions';
import { isAdmin, PRESENTATIONS_PATH, requirePresentationAccess } from '@/lib/auth';
import { presentations } from '@/lib/presentations';

export const metadata: Metadata = { title: 'Presentations — Squaberry', robots: { index: false, follow: false } };

export default async function PresentationsPage() {
  await requirePresentationAccess();
  const admin = await isAdmin();
  return (
    <main id="main" className="admin-login">
      <div className="admin-login-card presentations-card">
        <img className="admin-login-logo" src="/assets/squaberry-logo-hand.svg" alt="Squaberry" />
        <p className="mono">PRESENTATIONS</p>
        <h1>Our presentations.</h1>
        <p className="admin-muted">Each one opens full screen. Use the arrow keys or the buttons to move between slides.</p>
        <ul className="presentations-list">
          {presentations.map(item => (
            <li key={item.slug}>
              <a href={`${PRESENTATIONS_PATH}/${item.slug}`}>
                <strong>{item.title}</strong>
                <span>{item.description}</span>
                <small className="mono">{item.slides} slides · Updated {item.updated}</small>
              </a>
            </li>
          ))}
        </ul>
        <div className="presentations-foot">
          {admin ? <a href="/admin">Back to admin</a> : (
            <form action={logout}>
              <button type="submit">Sign out</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
