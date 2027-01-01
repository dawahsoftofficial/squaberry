// Task manager labels and colours, shared by the board (client) and its actions (server).

export const projectColours = ['#b3a8ff', '#8fe3b5', '#ffb38a', '#86b4ff', '#ff8fc8', '#ffd28a'] as const;

/** Longest message to the AI manager, in characters (about ten minutes of speech). */
export const MAX_NOTE_LENGTH = 8000;

/** Most pictures one message to the AI manager can carry. */
export const MAX_MANAGER_PICTURES = 6;

/** Who can open a project through its client link: nobody outside the team, or anyone with the link. */
export const shareModes = ['private', 'view', 'edit'] as const;
export type ShareMode = (typeof shareModes)[number];

/** Clients who add tasks or comments through a link are recorded as "Sara (client)". */
const CLIENT_SUFFIX = ' (client)';
export const isClientName = (name: string) => name.endsWith(CLIENT_SUFFIX);
export const clientName = (name: string) => `${name.replace(/\(client\)/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Client'}${CLIENT_SUFFIX}`;

export const taskColumns = [
  { status: 'todo', label: 'To do' },
  { status: 'doing', label: 'In progress' },
  { status: 'done', label: 'Done' },
] as const;

/** A real calendar day, "2027-01-31", in a year someone could mean (a date field sends 0002 while the year is being typed). */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

// --- Time spent on a task (kept in minutes, typed and shown in hours) ---

export const MAX_HOURS = 1000;
export const isMinutes = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_HOURS * 60;

/** "2.5", "2,5", "2h 30m", "45m" or "1:30" as minutes. Null for nothing typed, undefined when it can't be read. */
export function readHours(typed: string): number | null | undefined {
  const text = typed.trim().toLowerCase().replace(',', '.');
  if (!text) return null;
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(text);
  const plain = /^\d+(?:\.\d+)?$/.test(text);
  const parts = /^(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h))?\s*(?:(\d+)\s*(?:minutes?|mins?|m))?$/.exec(text);
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2]) : plain ? Math.round(Number(text) * 60) : parts ? Math.round(Number(parts[1] ?? 0) * 60) + Number(parts[2] ?? 0) : NaN;
  return isMinutes(minutes) ? minutes : undefined;
}

/** Hours to two decimals, as an invoice has them: 150 minutes → 2.5, 20 → 0.33. */
export const hoursOf = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
export const hoursText = (minutes: number) => String(hoursOf(minutes));
