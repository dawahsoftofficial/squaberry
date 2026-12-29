import type { OfficeState } from '@/lib/office';
import type { OfficeLook } from '@/lib/office-live/layout.mjs';

export type OfficeOptions = {
  root: HTMLElement;
  state: OfficeState;
  url: string;
  save: (room: string | null, look: OfficeLook) => Promise<{ state?: OfficeState; error?: string }>;
  tick: (taskId: number, done: boolean, backTo?: number) => Promise<{ from?: number; error?: string }>;
};
/** Starts the office inside `root` and returns how to stop it. */
export function startOffice(options: OfficeOptions): Promise<() => void>;
