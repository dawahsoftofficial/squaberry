'use server';

import { revalidatePath } from 'next/cache';
import { createApiKey, listApiKeys, revokeApiKey } from '@/lib/api-keys';
import { actorName, requireAdmin } from '@/lib/auth';
import { getApp } from '@/lib/connected-apps';

export type NewKeyState = { error: string; key: string; app: string };

/** Makes a key. It goes back to the page once and can't be read again. */
export async function createKeyAction(_previous: NewKeyState, formData: FormData): Promise<NewKeyState> {
  const access = await requireAdmin('api_keys');
  const app = getApp(String(formData.get('app') ?? ''));
  const name = String(formData.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Live server';
  if (!app) return { error: 'Choose a product.', key: '', app: '' };
  if ((await listApiKeys()).filter(key => key.app === app.slug).length >= 5) return { error: `${app.name} already has 5 keys. Switch off one you don’t use first.`, key: '', app: '' };
  const key = await createApiKey(app.slug, name, await actorName(access));
  revalidatePath('/admin/api-keys');
  return { error: '', key, app: app.name };
}

export async function revokeKeyAction(formData: FormData): Promise<void> {
  await requireAdmin('api_keys');
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await revokeApiKey(id);
  revalidatePath('/admin/api-keys');
}
