import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { EmailForm, NameForm, PasswordForm } from './ProfileForms';
import { initials } from '../onboarding-ui';
import { adminEmail, getAdminAccess } from '@/lib/auth';
import { getTeamUser } from '@/lib/data';
import { teamRoleLabels } from '@/lib/team-roles';

export const metadata: Metadata = { title: 'Your profile' };

/** Open to anyone signed in to the panel: it only ever shows and changes their own login. */
export default async function ProfilePage() {
  const access = await getAdminAccess();
  if (!access) redirect('/admin/login');
  const user = access.kind === 'team' ? await getTeamUser(access.id) : null;
  const name = user?.name ?? 'Admin';
  return (
    <>
      <div className="admin-head pf-head">
        <span className="pf-avatar" aria-hidden="true">{initials(name)}</span>
        <div>
          <h1>{name}</h1>
          <p className="admin-muted">{user ? `${teamRoleLabels[user.role]} · ${user.email}` : adminEmail()}</p>
        </div>
      </div>
      {user ? (
        <div className="pf-grid">
          <NameForm name={user.name} />
          <EmailForm email={user.email} />
          <PasswordForm />
        </div>
      ) : (
        <div className="ds-card"><p>This is the shared site admin login. Its email and password are ADMIN_EMAIL and ADMIN_PASSWORD in the server’s settings, so they’re changed there.</p></div>
      )}
    </>
  );
}
