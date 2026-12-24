import type { OpenTask } from './tasks';

// What the AI manager chases people about: worked out from dates alone, so it costs nothing to check.
// Everyone hears about their own tasks; the site admin and Administrators also hear about the team's.

/** Days without any change before a started task counts as stuck. */
const STUCK_DAYS = 5;

export type NudgeKind = 'overdue' | 'today' | 'tomorrow' | 'stuck';
export type Nudge = { id: number; projectId: number; title: string; project: string; assignee: string; mine: boolean; kind: NudgeKind; when: string };
export type Nudges = { today: string; items: Nudge[]; unassigned: number; undated: number };

const order: NudgeKind[] = ['overdue', 'today', 'tomorrow', 'stuck'];
const londonDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(date);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

export function nudgesFor(open: OpenTask[], projects: { id: number; name: string }[], me: string, leads: boolean, now = new Date()): Nudges {
  const today = londonDay(now);
  const names = new Map(projects.map(project => [project.id, project.name]));
  const items = open.flatMap((task): Nudge[] => {
    const mine = task.assignee === me;
    if (!mine && !leads) return [];
    const left = task.due_date ? daysBetween(today, task.due_date) : null;
    const found: [NudgeKind, string] | null =
      left !== null && left < 0 ? ['overdue', `${days(-left)} overdue`]
      : left === 0 ? ['today', 'Due today']
      : left === 1 ? ['tomorrow', 'Due tomorrow']
      : task.started && task.idle_days >= STUCK_DAYS ? ['stuck', `No change for ${days(task.idle_days)}`]
      : null;
    if (!found) return [];
    return [{ id: task.id, projectId: task.project_id, title: task.title, project: names.get(task.project_id) ?? '', assignee: task.assignee ?? '', mine, kind: found[0], when: found[1] }];
  });
  // Your own first, then the most pressing (the tasks already come soonest due first).
  items.sort((a, b) => Number(b.mine) - Number(a.mine) || order.indexOf(a.kind) - order.indexOf(b.kind));
  return { today, items, unassigned: leads ? open.filter(task => !task.assignee).length : 0, undated: open.filter(task => !task.due_date && (leads || task.assignee === me)).length };
}
