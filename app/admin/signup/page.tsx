import type { Metadata } from 'next';
import Link from 'next/link';
import '../admin-base.css';
import '../admin.css';
import SignupForm from './SignupForm';
import Logo from '@/components/Logo';
import { hashTeamInviteToken } from '@/lib/auth';
import { getTeamUserByInvite } from '@/lib/data';
import { teamRoleLabels, teamRoleSummaries } from '@/lib/team-roles';

export const metadata: Metadata = { title: 'Sign up — Squaberry', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ token?: string }> };

// Opened from the invite (or password reset) email. Showing the page doesn't use the link up; setting
// the password does, so email scanners that open links can't spend it.
export default async function SignupPage({ searchParams }: Props) {
  const token = String((await searchParams).token ?? '').slice(0, 100);
  const user = token ? await getTeamUserByInvite(hashTeamInviteToken(token)).catch(() => null) : null;
  const reset = Boolean(user?.signed_up_at);

  return (
    <main id="main" className="admin-login">
      <div className="admin-login-card">
        <Logo local className="admin-login-logo" />
        <p className="mono">{user ? teamRoleLabels[user.role].toUpperCase() : 'TEAM LOGIN'}</p>
        {user ? (
          <>
            <h1>{reset ? 'New password.' : 'Sign up.'}</h1>
            <p className="admin-muted">{reset ? 'Choose a new password for your admin login.' : `Choose a password for your admin login. You’ll be able to open: ${teamRoleSummaries[user.role].replace(/\.$/, '').toLowerCase()}.`}</p>
            <SignupForm token={token} name={user.name} email={user.email} reset={reset} />
          </>
        ) : (
          <>
            <h1>Link expired.</h1>
            <p className="admin-muted">This sign-up link has expired or has already been used. Ask whoever invited you to send a new one.</p>
            <p className="signup-foot"><Link href="/admin/login">Go to sign in</Link></p>
          </>
        )}
      </div>
    </main>
  );
}
