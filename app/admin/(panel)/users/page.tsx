import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth';
import { toggleTeamUser } from '../../actions';
import { listTeamUsers, type TeamUser } from '@/lib/data';
import { AddTeamUserForm, ResetPasswordButton } from './TeamUserForms';

export const metadata: Metadata = { title: 'Users' };

const roleLabels = { presentations: 'Presentations only' } as const;

function formatDate(date: Date | null): string {
  return date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';
}

export default async function UsersAdminPage() {
  await requireAdmin();
  let users: TeamUser[] = [];
  let failed = false;
  try {
    users = await listTeamUsers();
  } catch (error) {
    failed = true;
    console.error('Team users could not be loaded:', error instanceof Error ? error.message : error);
  }

  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">USERS</p>
          <h1>Team logins.</h1>
        </div>
      </div>
      <p className="admin-muted users-intro">
        People you give a login sign in on the admin sign-in page with their email and see only what their role allows.
        Presentations-only logins open <a href="/admin/presentations">the presentations</a> and nothing else.
      </p>
      {failed && <p className="admin-flash is-error" role="alert">The database couldn’t be reached. Check the DB_* settings and try again.</p>}

      {users.length > 0 && (
        <ul className="users-list">
          {users.map(user => (
            <li key={user.id} className={user.active ? undefined : 'is-off'}>
              <div className="users-who">
                <strong>{user.name}</strong>
                <span>{user.email}</span>
                <small className="mono">{roleLabels[user.role]} · Last sign-in {formatDate(user.last_login_at)}</small>
              </div>
              <span className={`status-badge ${user.active ? 'is-read' : 'is-archived'}`}>{user.active ? 'active' : 'off'}</span>
              <div className="users-actions">
                <ResetPasswordButton id={user.id} />
                <form action={toggleTeamUser}>
                  <input type="hidden" name="id" value={user.id} />
                  <input type="hidden" name="active" value={user.active ? '0' : '1'} />
                  <button type="submit" className="users-link">{user.active ? 'Switch off' : 'Switch on'}</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="users-add" aria-labelledby="add-user">
        <h2 id="add-user">Add a login</h2>
        <AddTeamUserForm />
      </section>
    </>
  );
}
