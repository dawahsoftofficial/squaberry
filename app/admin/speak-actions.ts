'use server';

import { requireAdmin } from '@/lib/auth';
import { replaceSpeakToken, speakToken } from '@/lib/task-links';

// The signed-in person's own "speak a task" link (/speak/<token>), shown on the Tasks page.

export async function getSpeakLinkAction(): Promise<string> {
  return speakToken(await requireAdmin('tasks'));
}

/** Makes a new link, so the old one stops working. */
export async function replaceSpeakLinkAction(): Promise<string> {
  return replaceSpeakToken(await requireAdmin('tasks'));
}
