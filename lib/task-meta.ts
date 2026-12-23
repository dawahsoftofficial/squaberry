// Task manager labels and colours, shared by the board (client) and its actions (server).

export const projectColours = ['#b3a8ff', '#8fe3b5', '#ffb38a', '#86b4ff', '#ff8fc8', '#ffd28a'] as const;

/** Longest voice note, in characters (about ten minutes of speech). */
export const MAX_NOTE_LENGTH = 8000;

export const taskColumns = [
  { status: 'todo', label: 'To do' },
  { status: 'doing', label: 'In progress' },
  { status: 'done', label: 'Done' },
] as const;
