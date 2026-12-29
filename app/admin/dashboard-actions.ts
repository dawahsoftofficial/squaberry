'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { addTrackedSite, hostOf, removeTrackedSite } from '@/lib/visits';

export type SiteState = { error: string; done: string };

/** Adds a client website that carries our footer logo but isn't in the portfolio. */
export async function addSiteAction(_previous: SiteState, formData: FormData): Promise<SiteState> {
  await requireAdmin('dashboard');
  const name = String(formData.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const typed = String(formData.get('url') ?? '').trim().slice(0, 280);
  const url = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!name) return { error: 'Enter the client’s name.', done: '' };
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hostOf(url))) return { error: 'Enter the website’s address, for example example.com.', done: '' };
  if ((await addTrackedSite(name, url)) === 'taken') return { error: 'That website, or one with that name, is already on the list.', done: '' };
  revalidatePath('/admin');
  return { error: '', done: `${name} added. Copy its link from the list.` };
}

export async function removeSiteAction(formData: FormData): Promise<void> {
  await requireAdmin('dashboard');
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await removeTrackedSite(id);
  revalidatePath('/admin');
}
