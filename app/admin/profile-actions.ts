'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getAdminAccess, isAdminEmail, startTeamSession } from '@/lib/auth';
import { getTeamUser, getTeamUserAuth, setTeamUserPassword } from '@/lib/data';
import { sendCustomerEmail } from '@/lib/mail';
import { hashPassword, verifyPassword } from '@/lib/password-hash.mjs';
import { changeTeamUserEmail, renameTeamUser } from '@/lib/profile';
import { linkBusy } from '@/lib/task-links';
import { isClientName } from '@/lib/task-meta';

// Your own profile: whoever is signed in can change only their own login. The site admin's email and
// password are in the server's settings, so there is nothing to change here for them.

export type ProfileState = { error: string; done: string };
const fail = (error: string): ProfileState => ({ error, done: '' });

async function me() {
  const access = await getAdminAccess();
  if (access?.kind !== 'team') redirect('/admin/login');
  const user = await getTeamUser(access.id);
  if (!user) redirect('/admin/login');
  return user;
}

/** Checks the password they typed, with a cap on tries so an unlocked screen can't be used to guess it. */
async function passwordProblem(id: number, formData: FormData): Promise<string> {
  if (linkBusy(`profile:${id}`, 10)) return 'Too many tries. Wait an hour and try again.';
  const auth = await getTeamUserAuth(id);
  return auth && verifyPassword(String(formData.get('current') ?? '').slice(0, 256), auth.password_hash) ? '' : 'Your current password isn’t right.';
}

export async function saveNameAction(_previous: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await me();
  const name = String(formData.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return fail('Enter your name.');
  if (name === user.name) return { error: '', done: 'That’s already your name.' };
  if (name.toLowerCase() === 'admin' || isClientName(name)) return fail('That name is used by the system. Choose another.');
  if (!(await renameTeamUser(user.id, name))) return fail('Someone on the team already has that name. Add a surname or initial so tasks go to the right person.');
  revalidatePath('/admin', 'layout');
  return { error: '', done: 'Name saved. Your tasks and comments show it too.' };
}

export async function saveEmailAction(_previous: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await me();
  const email = String(formData.get('email') ?? '').trim().toLowerCase().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.');
  if (email === user.email) return { error: '', done: 'That’s already your email.' };
  const problem = await passwordProblem(user.id, formData);
  if (problem) return fail(problem);
  if (isAdminEmail(email) || !(await changeTeamUserEmail(user.id, email))) return fail('Another login already uses that email.');
  // Tell the old address, in case it wasn't them.
  await sendCustomerEmail({
    to: { name: user.name, email: user.email },
    subject: 'Your Squaberry admin email was changed',
    heading: 'Your sign-in email was changed',
    paragraphs: [`Your Squaberry admin login now uses ${email}.`, 'If you didn’t change it, reply to this email straight away.'],
  }).catch(() => false);
  revalidatePath('/admin', 'layout');
  return { error: '', done: `Email saved. Sign in with ${email} from now on.` };
}

export async function savePasswordAction(_previous: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await me();
  const password = String(formData.get('password') ?? '').slice(0, 256);
  if (password.length < 12) return fail('Use at least 12 characters for your new password.');
  if (password !== String(formData.get('confirm') ?? '').slice(0, 256)) return fail('The two new passwords don’t match.');
  const problem = await passwordProblem(user.id, formData);
  if (problem) return fail(problem);
  const passwordHash = hashPassword(password);
  await setTeamUserPassword(user.id, passwordHash);
  await startTeamSession({ id: user.id, password_hash: passwordHash }); // the new password ends every session, this one too
  return { error: '', done: 'Password changed. You’ve been signed out on your other devices.' };
}
