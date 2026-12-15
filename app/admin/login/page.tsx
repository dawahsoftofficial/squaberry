import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import '../admin-base.css';
import '../admin.css';
import LoginForm from './LoginForm';
import { isAdmin, PRESENTATIONS_PATH, teamRole } from '@/lib/auth';
import { roleCanOpen, roleHome, sectionForPath } from '@/lib/team-roles';
import Logo from '@/components/Logo';

export const metadata: Metadata = { title: 'Sign in — Squaberry', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function AdminLoginPage({ searchParams }: Props) {
  const { next } = await searchParams;
  const target = typeof next === 'string' && /^\/admin(\/[a-z0-9-]+)*$/.test(next) ? next : '';
  if (await isAdmin()) redirect(target || '/admin');
  const role = await teamRole();
  if (role) redirect(target && (role === 'administrator' || roleCanOpen(role, sectionForPath(target))) ? target : roleHome(role));
  const forPresentation = target.startsWith(PRESENTATIONS_PATH);
  return (
    <main id="main" className="admin-login">
      <div className="admin-login-card">
        <Logo local className="admin-login-logo" />
        <p className="mono">{forPresentation ? 'PRESENTATIONS' : 'ADMIN'}</p>
        <h1>Sign in.</h1>
        <p className="admin-muted">
          {forPresentation ? 'Sign in with the email and password we sent you.' : 'Sign in with your email and password.'}
        </p>
        <LoginForm next={target} />
      </div>
    </main>
  );
}
