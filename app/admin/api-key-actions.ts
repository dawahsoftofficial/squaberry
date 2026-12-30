'use server';

import { revalidatePath } from 'next/cache';
import { createApiKey, listApiKeys, revokeApiKey } from '@/lib/api-keys';
import { addApp, getApp, removeApp, updateApp } from '@/lib/app-registry';
import { actorName, requireAdmin } from '@/lib/auth';
import { OTHER_PRODUCT } from '@/lib/connected-apps';

// Everything on the API keys page. Only the site admin and Administrators get past requireAdmin here.

const MAX_KEYS = 5;
const line = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const refresh = () => revalidatePath('/admin', 'layout'); // the sidebar and dashboard list products too

/** A web address, with https:// added if it was left off. '' when empty, null when it isn't one. */
function website(value: unknown): string | null {
  const typed = line(value, 280);
  if (!typed) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname) ? url.href.replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

export type NewKey = { product: string; name: string; otherName?: string; otherUrl?: string };
export type NewKeyReply = { error: string; field?: 'product' | 'otherName' | 'otherUrl' } | { error: ''; key: string; product: { slug: string; name: string } };

/** Makes a key, adding the product first if it's a new one. The key goes back once and can't be read again. */
export async function createKeyAction(input: NewKey): Promise<NewKeyReply> {
  const access = await requireAdmin('api_keys');
  const by = await actorName(access);
  const name = line(input.name, 80) || 'Live server';
  let product = input.product === OTHER_PRODUCT ? undefined : await getApp(line(input.product, 40));
  if (input.product === OTHER_PRODUCT) {
    const otherName = line(input.otherName, 60);
    const url = website(input.otherUrl);
    if (!otherName) return { error: 'Enter the product’s name.', field: 'otherName' };
    if (url === null) return { error: 'Enter a web address such as example.com, or leave it empty.', field: 'otherUrl' };
    product = (await addApp(otherName, url, by)) ?? undefined;
    if (!product) return { error: `${otherName} is already on the list. Choose it from the menu.`, field: 'otherName' };
  }
  if (!product) return { error: 'Choose a product.', field: 'product' };
  if ((await listApiKeys()).filter(key => key.app === product.slug).length >= MAX_KEYS) return { error: `${product.name} already has ${MAX_KEYS} keys. Switch off one you don’t use first.`, field: 'product' };
  const key = await createApiKey(product.slug, name, by);
  refresh();
  return { error: '', key, product: { slug: product.slug, name: product.name } };
}

export async function revokeKeyAction(formData: FormData): Promise<void> {
  await requireAdmin('api_keys');
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await revokeApiKey(id);
  refresh();
}

/** Renames an added product. Returns what's wrong, or ''. */
export async function updateProductAction(slug: string, name: string, url: string): Promise<string> {
  await requireAdmin('api_keys');
  const app = await getApp(line(slug, 40));
  const link = website(url);
  if (!app || app.builtIn) return 'That product can’t be changed here.';
  if (!line(name, 60)) return 'Enter the product’s name.';
  if (link === null) return 'Enter a web address such as example.com, or leave it empty.';
  if (!(await updateApp(app.slug, line(name, 60), link))) return 'Another product already has that name.';
  refresh();
  return '';
}

export async function removeProductAction(slug: string): Promise<void> {
  await requireAdmin('api_keys');
  const app = await getApp(line(slug, 40));
  if (app && !app.builtIn) await removeApp(app.slug);
  refresh();
}
