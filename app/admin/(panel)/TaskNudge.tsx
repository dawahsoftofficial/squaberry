'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { finishTaskAction, updateTaskAction } from '../tasks-actions';
import AdminIcon from './AdminIcon';
import { askManagerLater, openTaskHere } from './tasks/ask-manager';
import type { Nudge, Nudges } from '@/lib/task-nudges';

// The AI manager popping up, on any admin page, about deadlines and stuck tasks. "Later" hides what's
// showing for the rest of the day (on this device); anything new still pops up.

const SHOWN = 3;
const FIRST_CHECK = 1500;
const CHECK_EVERY = 30 * 60 * 1000;
const UNDATED = 'undated';
const keyOf = (item: Nudge) => `${item.id}:${item.kind}`;

export default function TaskNudge({ me }: { me: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const storageKey = `sq-nudges:${me}`;
  const [nudges, setNudges] = useState<Nudges | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState(false);

  const check = useCallback(async () => {
    const found = await fetch('/admin/tasks/nudges', { cache: 'no-store' }).then(response => (response.ok ? (response.json() as Promise<Nudges>) : null)).catch(() => null);
    if (!found) return;
    let saved: { day?: string; keys?: string[] } = {};
    try { saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}'); } catch { /* show everything */ }
    setHidden(saved.day === found.today ? saved.keys ?? [] : []);
    setNudges(found);
  }, [storageKey]);

  // Also after moving between pages, since tasks may have changed in between.
  useEffect(() => {
    const first = window.setTimeout(check, FIRST_CHECK);
    const timer = window.setInterval(() => { if (!document.hidden) void check(); }, CHECK_EVERY);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [check, pathname]);

  const items = nudges?.items.filter(item => !hidden.includes(keyOf(item))) ?? [];
  const undated = hidden.includes(UNDATED) ? 0 : nudges?.undated ?? 0;
  if (!nudges || (!items.length && !undated)) return null;
  const mine = items.filter(item => item.mine).length;
  const team = items.length - mine;

  // Dates come first when there's nothing else to chase: without them there are no deadlines to watch.
  const [heading, question] = mine ? [`${mine} of your tasks ${mine === 1 ? 'needs' : 'need'} attention`, 'What should I do first?']
    : team ? [`${team} team ${team === 1 ? 'task needs' : 'tasks need'} attention`, 'Review the board']
    : [`${undated} ${undated === 1 ? 'task has' : 'tasks have'} no due date`, 'Suggest due dates'];

  function later() {
    const keys = [...new Set([...hidden, ...items.map(keyOf), UNDATED])];
    localStorage.setItem(storageKey, JSON.stringify({ day: nudges!.today, keys }));
    setHidden(keys);
  }

  async function act(item: Nudge, work: () => Promise<unknown>) {
    setBusy(item.id);
    setProblem(false);
    try {
      await work();
      setNudges(current => current && { ...current, items: current.items.filter(other => other.id !== item.id) });
      router.refresh();
    } catch { setProblem(true); }
    setBusy(null);
  }
  const tomorrow = () => new Date(Date.parse(nudges.today) + 86400000).toISOString().slice(0, 10);

  return (
    <section className="tk-nudge" aria-label="Reminders from the AI manager">
      <header>
        <AdminIcon name="sparkles" />
        <h2 role="status">{heading}</h2>
        <button type="button" className="tk-icon-button" aria-label="Hide for today" title="Hide for today" onClick={later}><AdminIcon name="close" /></button>
      </header>
      {items.length > 0 ? <ul>
        {items.slice(0, SHOWN).map(item => (
          <li key={item.id}>
            <Link href={`/admin/tasks?project=${item.projectId}&task=${item.id}`} onClick={event => { if (openTaskHere(item.id)) event.preventDefault(); }}>{item.title}</Link>
            <p><b className={item.kind === 'overdue' ? 'is-overdue' : undefined}>{item.when}</b> · {item.project}{!item.mine && ` · ${item.assignee || 'Nobody yet'}`}</p>
            <div>
              <button type="button" disabled={busy !== null} onClick={() => void act(item, () => finishTaskAction(item.id))}>{busy === item.id ? 'Saving…' : 'Done'}</button>
              {(item.kind === 'overdue' || item.kind === 'today') && <button type="button" disabled={busy !== null} onClick={() => void act(item, () => updateTaskAction(item.id, { due: tomorrow() }))}>Move to tomorrow</button>}
            </div>
          </li>
        ))}
      </ul> : <p>Set dates and I’ll remind people before they’re due. I can suggest some for you to check.</p>}
      {(items.length > SHOWN || nudges.unassigned > 0 || (items.length > 0 && undated > 0)) && (
        <p className="tk-quiet">{[items.length > SHOWN && `${items.length - SHOWN} more`, nudges.unassigned > 0 && `${nudges.unassigned} open with nobody on ${nudges.unassigned === 1 ? 'it' : 'them'}`, items.length > 0 && undated > 0 && `${undated} with no due date`].filter(Boolean).join(' · ')}</p>
      )}
      {problem && <p className="tk-errors" role="alert">That couldn’t be saved. Try again.</p>}
      <footer>
        <button type="button" className="tk-next-assign" onClick={() => { later(); if (!askManagerLater(question)) router.push('/admin/tasks'); }}>{question}</button>
        <button type="button" className="tk-text-button" onClick={later}>Later</button>
      </footer>
    </section>
  );
}
