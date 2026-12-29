'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath, updateTag } from 'next/cache';
import { portfolioTag } from '@/lib/portfolio';
import {
  createSessionValue,
  hasFullAccess,
  hashTeamInviteToken,
  isAdminEmail,
  newTeamInviteToken,
  passwordMatches,
  requireAdmin,
  SESSION_COOKIE,
  signInTeamUser,
  startTeamSession,
  TEAM_COOKIE,
  TEAM_INVITE_HOURS,
} from '@/lib/auth';
import { generatePassword, hashPassword } from '@/lib/password-hash.mjs';
import { sendCustomerEmail } from '@/lib/mail';
import {
  archiveEnquiries,
  deleteEnquiries,
  deleteEnquiry,
  deletePortfolioItem,
  enquiryStatuses,
  portfolioSlugTaken,
  savePortfolioItem,
  setEnquiryStatus,
  createTeamUser,
  getTeamUser,
  getTeamUserLogin,
  completeTeamSignup,
  getTeamUserByInvite,
  setTeamInvite,
  setTeamUserActive,
  teamRoles,
  type EnquiryStatus,
  type TeamRole,
} from '@/lib/data';
import { getService } from '@/lib/services';
import { roleCanOpen, roleHome, sectionForPath, teamRoleLabels, teamRoleSummaries } from '@/lib/team-roles';
import { galleryImages, slugify } from '@/lib/case-study';

// --- Session --------------------------------------------------------------------------------

const failedLogins = new Map<string, number[]>();
const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type LoginState = { error: string; email?: string };

// Where to go after signing in: only our own admin pages, never another site.
function safeNext(value: FormDataEntryValue | null, fallback: string): string {
  const next = String(value ?? '');
  return /^\/admin(\/[a-z0-9-]+)*$/.test(next) ? next : fallback;
}

// One sign-in page for both, and both need an email: the admin email (ADMIN_EMAIL, else MAIL_TO) with
// ADMIN_PASSWORD signs in the site admin; any other email is a team login from /admin/users, which opens
// only what its role allows.
export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const headerList = await headers();
  const ip = headerList.get('x-forwarded-for')?.split(',')[0]?.trim() || headerList.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const attempts = (failedLogins.get(ip) ?? []).filter(time => time > now - LOGIN_WINDOW_MS);
  if (attempts.length >= LOGIN_LIMIT) {
    return { error: 'Too many attempts. Please wait 15 minutes and try again.', email: String(formData.get('email') ?? '').trim().slice(0, 160) };
  }

  const email = String(formData.get('email') ?? '').trim().slice(0, 160);
  const password = String(formData.get('password') ?? '').slice(0, 256);
  const fail = async (message: string) => {
    failedLogins.set(ip, [...attempts, now]);
    await new Promise(resolve => setTimeout(resolve, 800)); // slows password guessing
    return { error: message, email };
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter your email address.', email };

  if (!isAdminEmail(email)) {
    let team: Awaited<ReturnType<typeof signInTeamUser>> = null;
    try {
      team = await signInTeamUser(email, password);
    } catch (error) {
      console.error('Team sign-in failed:', error instanceof Error ? error.message : error);
      return { error: 'Sign-in isn’t available right now. Please try again shortly.', email };
    }
    if (!team) return fail('That email and password don’t match.');
    failedLogins.delete(ip);
    // Team logins go where they asked to, if their role opens it, otherwise to their home section.
    const next = safeNext(formData.get('next'), '');
    redirect(next && (team.role === 'administrator' || roleCanOpen(team.role, sectionForPath(next))) ? next : roleHome(team.role));
  }

  if (!passwordMatches(password)) return fail('That email and password don’t match.');

  failedLogins.delete(ip);
  const session = createSessionValue();
  (await cookies()).set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/admin',
    maxAge: session.maxAge,
  });
  redirect(safeNext(formData.get('next'), '/admin'));
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  jar.delete({ name: SESSION_COOKIE, path: '/admin' });
  jar.delete({ name: TEAM_COOKIE, path: '/admin' });
  redirect('/admin/login');
}

// --- Team logins ----------------------------------------------------------------------------

export type TeamUserState = { error: string; sent?: { name: string; email: string; link?: string } };

const siteUrl = () => (process.env.SITE_URL || 'https://squaberry.co.uk').replace(/\/$/, '');

// Emails a one-time link to /admin/signup, where the person sets their own password. The same link
// resets a forgotten password for someone who has already signed up. Returns the link only if the
// email couldn't be sent, so the admin can pass it on another way.
async function emailTeamLink(user: { id: number; name: string; email: string; role: TeamRole; signed_up_at?: Date | null }): Promise<string | undefined> {
  const { token, hash, expiresAt } = newTeamInviteToken();
  await setTeamInvite(user.id, hash, expiresAt);
  const link = `${siteUrl()}/admin/signup?token=${token}`;
  const reset = Boolean(user.signed_up_at);
  const sent = await sendCustomerEmail({
    to: { name: user.name, email: user.email },
    subject: reset ? 'Set a new password for the Squaberry admin' : 'You’re invited to the Squaberry admin',
    heading: reset ? 'Set a new password' : `Welcome to the team, ${user.name.split(/\s+/)[0]}`,
    paragraphs: reset
      ? ['Use the button below to choose a new password for your Squaberry admin login.']
      : [`You’ve been given a ${teamRoleLabels[user.role]} login for the Squaberry admin. ${teamRoleSummaries[user.role]}`, 'Use the button below to choose your password and finish signing up.'],
    details: [['Sign-in email', user.email], ['Role', teamRoleLabels[user.role]]],
    button: { label: reset ? 'Set my new password' : 'Set up my login', url: link },
    fine: `This link works once and expires in ${TEAM_INVITE_HOURS} hours. If you weren’t expecting it, you can ignore this email.`,
  }).catch(() => false);
  return sent ? undefined : link;
}

export async function addTeamUser(_previous: TeamUserState, formData: FormData): Promise<TeamUserState> {
  const access = await requireAdmin('users');
  const name = String(formData.get('name') ?? '').trim().slice(0, 80);
  const email = String(formData.get('email') ?? '').trim().toLowerCase().slice(0, 160);
  const role = String(formData.get('role') ?? '') as TeamRole;
  if (!name) return { error: 'Enter a name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  if (!teamRoles.includes(role)) return { error: 'Choose a role.' };
  if (role === 'administrator' && !hasFullAccess(access)) return { error: 'Only an Administrator can add another Administrator.' };
  if (isAdminEmail(email)) return { error: 'That email is the site admin’s sign-in.' };
  if (await getTeamUserLogin(email)) return { error: 'There is already a login with that email.' };
  // No usable password until they sign up: the stored hash is of a random secret nobody knows.
  const id = await createTeamUser({ name, email, role, passwordHash: hashPassword(generatePassword()) });
  const link = await emailTeamLink({ id, name, email, role });
  revalidatePath('/admin/users');
  return { error: '', sent: { name, email, link } };
}

export async function sendTeamLink(_previous: TeamUserState, formData: FormData): Promise<TeamUserState> {
  const access = await requireAdmin('users');
  const user = await getTeamUser(idFrom(formData));
  if (!user) return { error: 'That login no longer exists.' };
  if (!user.active) return { error: 'Switch the login on first.' };
  if (user.role === 'administrator' && !hasFullAccess(access)) return { error: 'Only an Administrator can change an Administrator’s login.' };
  const link = await emailTeamLink(user);
  revalidatePath('/admin/users');
  return { error: '', sent: { name: user.name, email: user.email, link } };
}

export async function toggleTeamUser(formData: FormData): Promise<void> {
  const access = await requireAdmin('users');
  const user = await getTeamUser(idFrom(formData));
  if (!user || (user.role === 'administrator' && !hasFullAccess(access))) redirect('/admin/users?error=admin');
  if (access.kind === 'team' && access.id === user.id) redirect('/admin/users?error=self');
  await setTeamUserActive(user.id, formData.get('active') === '1');
  revalidatePath('/admin/users');
}

// --- Team sign-up (/admin/signup) -----------------------------------------------------------

export type SignupState = { error: string };

export async function completeSignup(_previous: SignupState, formData: FormData): Promise<SignupState> {
  const token = String(formData.get('token') ?? '').slice(0, 100);
  const name = String(formData.get('name') ?? '').trim().slice(0, 80);
  const password = String(formData.get('password') ?? '').slice(0, 256);
  const confirm = String(formData.get('confirm') ?? '').slice(0, 256);
  const hash = hashTeamInviteToken(token);
  const user = token ? await getTeamUserByInvite(hash) : null;
  if (!user) return { error: 'This link has expired or has already been used. Ask for a new one.' };
  if (!name) return { error: 'Enter your name.' };
  if (password.length < 12) return { error: 'Use at least 12 characters for your password.' };
  if (password !== confirm) return { error: 'The two passwords don’t match.' };
  const passwordHash = hashPassword(password);
  if (!(await completeTeamSignup(user.id, hash, name, passwordHash))) return { error: 'This link has expired or has already been used. Ask for a new one.' };
  await startTeamSession({ id: user.id, password_hash: passwordHash });
  redirect(roleHome(user.role));
}

// --- Enquiries ------------------------------------------------------------------------------

function idFrom(formData: FormData): number {
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id < 1) throw new Error('Invalid id');
  return id;
}

export async function updateEnquiryStatus(formData: FormData): Promise<void> {
  await requireAdmin('enquiries');
  const status = String(formData.get('status')) as EnquiryStatus;
  if (!enquiryStatuses.includes(status)) throw new Error('Invalid status');
  const id = idFrom(formData);
  await setEnquiryStatus(id, status);
  revalidatePath('/admin', 'layout');
}

// Bulk actions from the inbox: the selected rows' ids, the action, and the filters to return to.
export async function bulkEnquiryAction(formData: FormData): Promise<void> {
  await requireAdmin('enquiries');
  const ids = [...new Set(formData.getAll('ids').map(Number))].filter(id => Number.isInteger(id) && id > 0).slice(0, 500);
  const back = new URLSearchParams();
  const status = String(formData.get('status') ?? '');
  const type = String(formData.get('type') ?? '');
  if (/^(new|read|archived|all)$/.test(status)) back.set('status', status);
  if (/^(project|product)$/.test(type)) back.set('type', type);
  if (formData.get('action') === 'archive') {
    back.set('archived', String(await archiveEnquiries(ids)));
  } else if (formData.get('action') === 'delete' && formData.get('confirm') === 'yes') {
    back.set('deleted', String(await deleteEnquiries(ids)));
  }
  revalidatePath('/admin', 'layout');
  redirect(`/admin/enquiries?${back}`);
}

export async function removeEnquiry(formData: FormData): Promise<void> {
  await requireAdmin('enquiries');
  await deleteEnquiry(idFrom(formData));
  revalidatePath('/admin', 'layout');
  redirect('/admin/enquiries?deleted=1');
}

// --- Portfolio ------------------------------------------------------------------------------

export type PortfolioFormState = {
  error: string;
  fields: Partial<Record<'title' | 'service_slug' | 'site_url' | 'image_url' | 'slug' | 'gallery', string>>;
};

function text(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? '').trim().slice(0, max);
}

function validUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function savePortfolio(_previous: PortfolioFormState, formData: FormData): Promise<PortfolioFormState> {
  await requireAdmin('portfolio');
  const id = Number(formData.get('id')) || null;
  const serviceSlug = text(formData, 'service_slug', 60);
  const title = text(formData, 'title', 120);
  const siteUrl = text(formData, 'site_url', 500);
  const imageUrl = text(formData, 'image_url', 500);

  const slug = slugify(text(formData, 'slug', 140) || title);
  const gallery = text(formData, 'gallery', 6000);

  const fields: PortfolioFormState['fields'] = {};
  if (!getService(serviceSlug)) fields.service_slug = 'Choose a service.';
  if (!title) fields.title = 'Add a project title.';
  if (siteUrl && !validUrl(siteUrl)) fields.site_url = 'Use a full address starting with https://';
  // Images may be full addresses or files in /public (e.g. /assets/portfolio/shop.png).
  const sitePath = /^\/(?!\/)[\w\-./]+$/.test(imageUrl);
  if (imageUrl && !sitePath && !validUrl(imageUrl)) fields.image_url = 'Use a full image address starting with https://, or a site path starting with /';
  if (title && !slug) fields.slug = 'Use letters or numbers in the page address.';
  else if (slug && (await portfolioSlugTaken(slug, id))) fields.slug = 'Another project already uses this page address.';
  const galleryLines = gallery.split('\n').filter(line => line.trim());
  if (galleryLines.length !== galleryImages(gallery).length) fields.gallery = 'Each line needs an image address (https://… or a site path starting with /), optionally followed by | and a description.';
  if (Object.keys(fields).length) return { error: 'Please fix the highlighted fields.', fields };

  await savePortfolioItem(id, {
    service_slug: serviceSlug,
    title,
    client: text(formData, 'client', 120) || null,
    summary: text(formData, 'summary', 400) || null,
    site_url: siteUrl || null,
    image_url: imageUrl || null,
    sort_order: Number.parseInt(String(formData.get('sort_order') ?? '0'), 10) || 0,
    published: formData.get('published') === 'on',
    slug,
    intro: text(formData, 'intro', 600) || null,
    scope: text(formData, 'scope', 600) || null,
    overview: text(formData, 'overview', 8000) || null,
    challenge: text(formData, 'challenge', 8000) || null,
    solution: text(formData, 'solution', 8000) || null,
    results: text(formData, 'results', 8000) || null,
    gallery: gallery || null,
    quote: text(formData, 'quote', 2000) || null,
    quote_name: text(formData, 'quote_name', 120) || null,
    quote_role: text(formData, 'quote_role', 120) || null,
  });
  updateTag(portfolioTag); // public pages read the portfolio through a cache (lib/portfolio.ts)
  revalidatePath('/admin', 'layout');
  revalidatePath(`/services/${serviceSlug}`);
  revalidatePath('/work', 'layout');
  redirect('/admin/portfolio?saved=1');
}

export async function removePortfolio(formData: FormData): Promise<void> {
  await requireAdmin('portfolio');
  await deletePortfolioItem(idFrom(formData));
  updateTag(portfolioTag);
  revalidatePath('/admin', 'layout');
  redirect('/admin/portfolio?deleted=1');
}
