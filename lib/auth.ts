import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getTeamUser, getTeamUserAuth, getTeamUserLogin, recordTeamUserLogin } from '@/lib/data';
import { adminSections, roleCanOpen, roleHome, type AdminSection, type TeamRole } from '@/lib/team-roles';
import { hashPassword, verifyPassword } from '@/lib/password-hash.mjs';

// Single-admin login: the admin email (ADMIN_EMAIL) and ADMIN_PASSWORD, and a signed, expiring cookie
// (HMAC with ADMIN_SESSION_SECRET) marks the session. Every admin page and action calls
// requireAdmin(section), which also lets in team logins whose role opens that section (lib/team-roles.ts).

export const SESSION_COOKIE = 'sq_admin';
const SESSION_HOURS = 12;
const DUMMY_HASH = hashPassword('not-a-real-password');

function secret(): string {
  const value = process.env.ADMIN_SESSION_SECRET ?? '';
  if (value.length < 32) throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  return value;
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// The site admin signs in with this email and ADMIN_PASSWORD. ADMIN_EMAIL, or the team inbox
// (MAIL_TO) when it isn't set.
export function adminEmail(): string {
  return (process.env.ADMIN_EMAIL || process.env.MAIL_TO || '').trim().toLowerCase();
}

export function isAdminEmail(email: string): boolean {
  const expected = adminEmail();
  return expected !== '' && email.trim().toLowerCase() === expected;
}

export function passwordMatches(candidate: string): boolean {
  const expected = process.env.ADMIN_PASSWORD ?? '';
  if (expected.length < 12) throw new Error('ADMIN_PASSWORD must be set to at least 12 characters.');
  // Compare HMACs so the comparison takes the same time whatever the input length.
  return safeEqual(sign(`pw:${candidate}`), sign(`pw:${expected}`));
}

export function createSessionValue(): { value: string; maxAge: number } {
  const maxAge = SESSION_HOURS * 60 * 60;
  const expires = Math.floor(Date.now() / 1000) + maxAge;
  return { value: `${expires}.${sign(`session:${expires}`)}`, maxAge };
}

export async function isAdmin(): Promise<boolean> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const [expires, signature] = value.split('.');
  if (!expires || !signature || Number(expires) < Date.now() / 1000) return false;
  return safeEqual(signature, sign(`session:${expires}`));
}

export type AdminAccess = { kind: 'admin' } | { kind: 'team'; id: number; role: TeamRole };

/** Who is signed in to the admin (memoised per request). */
export const getAdminAccess = cache(async (): Promise<AdminAccess | null> => {
  if (await isAdmin()) return { kind: 'admin' };
  const team = await teamSession();
  return team ? { kind: 'team', ...team } : null;
});

/** True for the site admin and Administrators. */
export const hasFullAccess = (access: AdminAccess | null) => access?.kind === 'admin' || access?.role === 'administrator';

/** The name to record against things someone does ("Admin" for the site admin). */
export async function actorName(access: AdminAccess): Promise<string> {
  if (access.kind === 'admin') return 'Admin';
  return (await getTeamUser(access.id).catch(() => null))?.name ?? 'Team member';
}

export function canOpen(access: AdminAccess | null, section: AdminSection): boolean {
  if (!access) return false;
  return hasFullAccess(access) || (access.kind === 'team' && roleCanOpen(access.role, section));
}

/** The admin sections this person can open, in sidebar order. */
export function openSections(access: AdminAccess | null): AdminSection[] {
  return adminSections.filter(section => canOpen(access, section));
}

/**
 * Guards an admin page or action. Without a section only the site admin and Administrators get in;
 * with one, team logins whose role opens it do too. Anyone else goes to their own home section.
 */
export async function requireAdmin(section?: AdminSection): Promise<AdminAccess> {
  const access = await getAdminAccess();
  if (!access) redirect('/admin/login');
  if (hasFullAccess(access) || (section && canOpen(access, section))) return access;
  redirect(access.kind === 'team' ? roleHome(access.role) : '/admin');
}

// Team logins (team_users, managed at /admin/users) sign in on the same page with their email.
// Their signed cookie carries the user id and a fingerprint of the password hash, and every check
// reads the row again, so switching a login off or resetting its password ends its sessions.
// What each role opens is in lib/team-roles.ts ('presentations' opens only /admin/presentations).

export const TEAM_COOKIE = 'sq_team';
export const PRESENTATIONS_PATH = '/admin/presentations';
const TEAM_HOURS = 24 * 7;

function teamSignature(id: number, expires: string, passwordHash: string): string {
  return sign(`team:${id}:${expires}:${passwordHash.slice(-24)}`);
}

export async function signInTeamUser(email: string, password: string): Promise<{ id: number; role: TeamRole } | null> {
  const user = await getTeamUserLogin(email.trim().toLowerCase());
  // Hash anyway when the email is unknown, so the reply takes about as long either way.
  const ok = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.active) return null;
  await startTeamSession(user);
  return { id: user.id, role: user.role };
}

/** Sets the team cookie for a login (after a password check, or on finishing sign-up). */
export async function startTeamSession(user: { id: number; password_hash: string }): Promise<void> {
  const maxAge = TEAM_HOURS * 60 * 60;
  const expires = String(Math.floor(Date.now() / 1000) + maxAge);
  (await cookies()).set(TEAM_COOKIE, `${user.id}.${expires}.${teamSignature(user.id, expires, user.password_hash)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/admin',
    maxAge,
  });
  await recordTeamUserLogin(user.id).catch(() => undefined);
}

// Sign-up links for team logins: a random token in the emailed link, only its SHA-256 stored.
export const TEAM_INVITE_HOURS = 48;
export function newTeamInviteToken(): { token: string; hash: string; expiresAt: Date } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashTeamInviteToken(token), expiresAt: new Date(Date.now() + TEAM_INVITE_HOURS * 60 * 60 * 1000) };
}
export const hashTeamInviteToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function teamSession(): Promise<{ id: number; role: TeamRole } | null> {
  const value = (await cookies()).get(TEAM_COOKIE)?.value ?? '';
  const [idText, expires, signature] = value.split('.');
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1 || !expires || !signature || Number(expires) < Date.now() / 1000) return null;
  const user = await getTeamUserAuth(id).catch(() => null);
  if (!user || !user.active) return null;
  return safeEqual(signature, teamSignature(id, expires, user.password_hash)) ? { id, role: user.role } : null;
}

export async function teamRole(): Promise<TeamRole | null> {
  return (await teamSession())?.role ?? null;
}

export async function canViewPresentations(): Promise<boolean> {
  return canOpen(await getAdminAccess(), 'presentations');
}

export async function requirePresentationAccess(): Promise<void> {
  if (!(await canViewPresentations())) redirect(`/admin/login?next=${encodeURIComponent(PRESENTATIONS_PATH)}`);
}
