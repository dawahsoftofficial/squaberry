// How reminders (TaskNudge) talk to the Tasks page: open a card, or ask the AI manager something.
//
// Questions are handed to the AI manager from elsewhere in the admin. The manager lives on the Tasks page:
// if it's there it takes the question at once, otherwise it picks it up when that page opens.

const KEY = 'sq-ask-manager';
const EVENT = 'sq-ask-manager';

/** Returns true when the manager is on this page and has taken the question. */
export function askManagerLater(question: string): boolean {
  sessionStorage.setItem(KEY, question);
  window.dispatchEvent(new Event(EVENT));
  return sessionStorage.getItem(KEY) === null;
}

export function takeQuestion(): string | null {
  const question = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return question;
}

export function onQuestion(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

const OPEN = 'sq-open-task';

/** Returns true when the card is on the board being shown, and has been opened there. */
export function openTaskHere(id: number): boolean {
  return !window.dispatchEvent(new CustomEvent(OPEN, { detail: id, cancelable: true }));
}

/** `open` returns true if it opened the card. */
export function onOpenTask(open: (id: number) => boolean): () => void {
  const listener = (event: Event) => { if (open((event as CustomEvent<number>).detail)) event.preventDefault(); };
  window.addEventListener(OPEN, listener);
  return () => window.removeEventListener(OPEN, listener);
}
