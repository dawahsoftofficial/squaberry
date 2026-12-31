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
