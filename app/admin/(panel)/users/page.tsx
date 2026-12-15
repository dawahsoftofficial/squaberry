import type { Metadata } from 'next';
import { hasFullAccess, requireAdmin } from '@/lib/auth';
import { toggleTeamUser } from '../../actions';
import { listTeamUsers, type TeamUser } from '@/lib/data';
import { teamRoleLabels, teamRoles, teamRoleSummaries } from '@/lib/team-roles';
import { AddTeamUserForm, SendLinkButton } from './TeamUserForms';

export const metadata: Metadata = { title: 'Users' };

type Props = { searchParams: Promise<{ error?: string }> };

const errors: Record<string, string> = {
  admin: 'Only an Administrator can change an Administrator’s login.',
  self: 'You can’t switch off your own login.',
};

function formatDate(date: Date | null): string {
  return date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';
}

function status(user: TeamUser): { label: string; tone: string } {
  if (!user.active) return { label: 'Off', tone: 'is-archived' };
  if (!user.signed_up_at) return { label: 'Invited', tone: 'is-new' };
  return { label: 'Active', tone: 'is-read' };
}

export default async function UsersAdminPage({ searchParams }: Props) {
  const access = await requireAdmin('users');
  const { error } = await searchParams;
  const full = hasFullAccess(access);
  let users: TeamUser[] = [];
  let failed = false;
  try {
    users = await listTeamUsers();
  } catch (problem) {
    failed = true;
    console.error('Team users could not be loaded:', problem instanceof Error ? problem.message : problem);
  }
  const roles = teamRoles.filter(role => full || role !== 'administrator');

  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">USERS</p>
          <h1>Team logins.</h1>
        </div>
      </div>
      <p className="admin-muted users-intro">
        Invite someone by email: they choose their own password on the sign-up page, then sign in on the admin sign-in page and see only what their role allows.
      </p>
      {failed && <p className="admin-flash is-error" role="alert">The database couldn’t be reached. Check the DB_* settings and try again.</p>}
      {error && errors[error] && <p className="admin-flash is-error" role="alert">{errors[error]}</p>}

      <dl className="users-roles">
        {teamRoles.map(role => (
          <div key={role}><dt>{teamRoleLabels[role]}</dt><dd>{teamRoleSummaries[role]}</dd></div>
        ))}
      </dl>

      {users.length > 0 && (
        <ul className="users-list">
          {users.map(user => {
            const state = status(user);
            const locked = user.role === 'administrator' && !full;
            const self = access.kind === 'team' && access.id === user.id;
            return (
              <li key={user.id} className={user.active ? undefined : 'is-off'}>
                <div className="users-who">
                  <strong>{user.name} <span className="users-role">{teamRoleLabels[user.role]}</span></strong>
                  <span>{user.email}</span>
                  <small className="mono">
                    {user.signed_up_at ? `Last sign-in ${formatDate(user.last_login_at)}` : user.invite_expires_at && new Date(user.invite_expires_at) > new Date() ? `Invite sent · expires ${formatDate(user.invite_expires_at)}` : 'Invite expired'}
                  </small>
                </div>
                <span className={`status-badge ${state.tone}`}>{state.label}</span>
                <div className="users-actions">
                  {!locked && user.active ? <SendLinkButton id={user.id} signedUp={Boolean(user.signed_up_at)} /> : null}
                  {!locked && !self && (
                    <form action={toggleTeamUser}>
                      <input type="hidden" name="id" value={user.id} />
                      <input type="hidden" name="active" value={user.active ? '0' : '1'} />
                      <button type="submit" className="users-link">{user.active ? 'Switch off' : 'Switch on'}</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <section className="users-add" aria-labelledby="add-user">
        <h2 id="add-user">Invite someone</h2>
        <AddTeamUserForm roles={roles} />
      </section>
    </>
  );
}
