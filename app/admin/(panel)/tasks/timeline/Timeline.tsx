'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import AdminIcon from '../../AdminIcon';
import { updateTaskAction } from '../../../tasks-actions';
import { initials } from '../task-ui';
import type { PlanTask } from '@/lib/task-plan';

// A Gantt chart of every board: a row for each task, under the person who has it. A bar runs from the day the
// task starts (the day it was added, unless a start date is set) to the day it's due (or was finished).
// Drag a bar to move the task, or its ends to change the start and due dates; it saves when you let go. On touch
// screens press and hold first, so swiping still scrolls. Pressing a task opens it on its board.

const DAY = 864e5;
const BACK = 42; // the furthest back it goes for tasks with no start date, in days; older bars start at the edge
const FAR = 180; // and for tasks that have one
const AHEAD = 365;
const HOLD = 350; // how long a finger rests on a bar to pick it up, in ms
const number = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const show = (n: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(n * DAY);
const short = (day: string) => show(number(day), { day: 'numeric', month: 'short' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hrefOf = (task: PlanTask) => `/admin/tasks?project=${task.projectId}&task=${task.id}`;

/** What's stored: '' for a date that isn't set. */
type Dates = { start: string; due: string };
/** Which part of a bar is being changed: all of it, its start or its due date. */
type Part = 'move' | 'start' | 'due';
type Edit = Dates & { id: number; part: Part };
type Grab = { task: PlanTask; part: Part; pointer: number; x: number; y: number; lastX: number; day: number; active: boolean; moved: boolean; stop: () => void };
type Message = { text: string; undo?: boolean; failed?: boolean };

const datesOf = ({ start, due }: Dates): Dates => ({ start, due });
const same = (a: Dates, b: Dates) => a.start === b.start && a.due === b.due;

/** The days a task covers. With no due date it runs until today. */
function spanOf(task: PlanTask, now: number) {
  const added = number(task.added), due = task.due ? number(task.due) : null;
  const from = task.start ? number(task.start) : due === null ? added : Math.min(added, due);
  return { from, to: due ?? Math.max(now, from) };
}

/** A task's dates once part of its bar has moved `by` days. The start never passes the due date. */
function changed(task: PlanTask, part: Part, by: number, now: number): Dates {
  const { from, to } = spanOf(task, now), first = now - 365, last = now + 730;
  if (part === 'due') return { start: task.start || (number(task.added) > from ? iso(from) : ''), due: iso(Math.max(from, Math.min(to + by, Math.max(last, to)))) };
  if (!by) return datesOf(task);
  if (part === 'start') return { start: iso(Math.min(Math.max(from + by, Math.min(first, from)), task.due ? to : last)), due: task.due };
  const step = Math.max(Math.min(0, first - from), Math.min(by, Math.max(0, last - to)));
  return { start: iso(from + step), due: iso(to + step) };
}

function datesText(task: PlanTask, now: number) {
  const { from, to } = spanOf(task, now);
  if (!task.due) return `${short(iso(from))}, no due date`;
  return from === to ? short(task.due) : `${short(iso(from))} – ${short(task.due)}`;
}

/** The width of a day and of the names' column, in pixels. */
function sizes(box: HTMLElement) {
  const style = getComputedStyle(box);
  return { width: parseFloat(style.getPropertyValue('--day')), name: parseFloat(style.getPropertyValue('--name')) };
}

export default function Timeline({ tasks: loaded, people, today }: { tasks: PlanTask[]; people: string[]; today: string }) {
  const [person, setPerson] = useState<string | null>(null);
  const [project, setProject] = useState(0);
  const [finished, setFinished] = useState(false);
  const router = useRouter();
  const scroller = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const now = number(today);

  // Dates changed here that the page's own copy may not have yet, and the change being made right now.
  const [moves, setMoves] = useState<Record<number, Dates>>({});
  const [edit, setEditState] = useState<Edit | null>(null);
  const editing = useRef<Edit | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [spoken, setSpoken] = useState('');
  const [seen, setSeen] = useState({ from: Infinity, to: -Infinity }); // the chart only grows while you work on it
  const grab = useRef<Grab | null>(null);
  const dragged = useRef(false); // the click that ends a drag isn't a press
  const keys = useRef<{ task: PlanTask; timer: number } | null>(null);
  const lastMove = useRef<{ task: PlanTask; before: Dates } | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const turns = useRef(new Map<number, number>());
  const stored = useRef(new Map<number, Dates>()); // what the server last said yes to

  // Rows stay where they are while you plan: the server's order follows the due dates, so without this a row
  // would jump away as soon as it was dropped.
  const [order] = useState(() => new Map(loaded.map((task, i) => [task.id, i])));
  const tasks = useMemo(
    () => loaded.map(task => ({ ...task, ...moves[task.id], ...(edit?.id === task.id ? datesOf(edit) : null) })).sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)),
    [loaded, moves, edit, order],
  );

  const projects = [...new Map(tasks.map(task => [task.projectId, task.project]))].sort((a, b) => a[1].localeCompare(b[1], 'en'));
  // The whole team, then anyone else who still has tasks, then the tasks nobody has.
  const names = useMemo(() => [...new Set([...people, ...tasks.flatMap(task => task.assignee || [])]), ''], [people, tasks]);
  const shown = tasks.filter(task => (finished || !task.done) && (!project || task.projectId === project) && (person === null || task.assignee === person));
  const groups = names.filter(name => person === null || name === person).map(name => ({ name, rows: shown.filter(task => task.assignee === name) })).filter(group => group.rows.length || (group.name && !project));

  const start = Math.min(now - 7, seen.from, ...shown.map(task => (task.start ? Math.max(now - FAR, number(task.start)) : Math.max(now - BACK, number(task.added)))));
  const end = Math.max(now + 21, seen.to, ...shown.map(task => (task.due ? Math.min(now + AHEAD, number(task.due) + 3) : 0)));
  const days = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const months = days.filter((n, i) => i === 0 || show(n, { day: 'numeric' }) === '1');

  // Opens a week back, or less where there isn't room, so today is always in view. When days are added at the
  // left later on, it scrolls by as much, so nothing appears to move.
  const origin = useRef<number | null>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const { width, name } = sizes(box);
    if (origin.current === null) box.scrollLeft = Math.max(0, (now - start - Math.min(7, Math.floor((box.clientWidth - name) / width / 2))) * width);
    else box.scrollLeft += (origin.current - start) * width;
    origin.current = start;
  }, [now, start]);

  // --- Saving ------------------------------------------------------------------------------------
  // Fresh dates from the server replace the ones kept here, unless something is still being saved.
  useEffect(() => { if (!waiting.current) { stored.current.clear(); setMoves({}); } }, [loaded]);

  // One at a time and in order. A change that a later one to the same task has overtaken isn't sent at all.
  function save(task: PlanTask, before: Dates, next: Dates, undoing = false) {
    if (same(before, next)) return;
    const { id } = task, turn = (turns.current.get(id) ?? 0) + 1, text = datesText({ ...task, ...next }, now);
    turns.current.set(id, turn);
    if (!stored.current.has(id)) stored.current.set(id, before);
    setMoves(current => ({ ...current, [id]: next }));
    lastMove.current = undoing ? null : { task, before };
    setMessage({ text: `“${task.title}” ${undoing ? 'is back to' : 'is now'} ${text}`, undo: !undoing });
    setSpoken(`${task.title}: ${text}. ${undoing ? 'Undone' : 'Saved'}.`);
    waiting.current += 1;
    queue.current = queue.current.then(async () => {
      if (turns.current.get(id) === turn) {
        const saved = await updateTaskAction(id, { start: next.start || null, due: next.due || null }).catch(() => false);
        if (saved) stored.current.set(id, next);
        else if (turns.current.get(id) === turn) {
          const back = stored.current.get(id) ?? before, sorry = `“${task.title}” couldn’t be saved, so it’s back to ${datesText({ ...task, ...back }, now)}. Try again in a moment.`;
          setMoves(current => ({ ...current, [id]: back }));
          if (lastMove.current?.task.id === id) lastMove.current = null;
          setMessage({ text: sorry, failed: true });
          setSpoken(sorry);
        }
      }
      waiting.current -= 1;
    });
  }

  function undo() {
    const last = lastMove.current, task = last && tasks.find(item => item.id === last.task.id);
    if (last && task) save(task, datesOf(task), last.before, true);
  }

  useEffect(() => {
    if (!message || message.failed) return;
    const timer = window.setTimeout(() => setMessage(null), 8000);
    return () => window.clearTimeout(timer);
  }, [message]);

  // --- Changing a bar ----------------------------------------------------------------------------
  function preview(task: PlanTask, part: Part, dates: Dates) {
    const next = { ...dates, id: task.id, part }, { from, to } = spanOf({ ...task, ...dates }, now);
    editing.current = next;
    setEditState(next);
    setSeen(current => ({ from: Math.min(current.from, origin.current ?? start, Math.max(from, now - 365)), to: Math.max(current.to, end, to) }));
  }

  function settle(task: PlanTask, keep: boolean) {
    const next = editing.current;
    editing.current = null;
    setEditState(null);
    if (keep && next) save(task, datesOf(task), datesOf(next));
    else if (!keep) setSpoken(`${task.title}: ${datesText(task, now)}. Not changed.`);
  }

  function press(event: PointerEvent<HTMLButtonElement>, row: PlanTask) {
    if (grab.current || event.button !== 0 || !event.isPrimary) return;
    settleKeys();
    dragged.current = false;
    const button = event.currentTarget, touch = event.pointerType !== 'mouse', box = scroller.current;
    const track = button.parentElement;
    if (!box || !track) return;
    const { width, name } = sizes(box);
    const dayAt = (x: number) => (origin.current ?? start) + (x - track.getBoundingClientRect().left) / width;
    const part = ((event.target as HTMLElement).closest<HTMLElement>('[data-part]')?.dataset.part ?? 'move') as Part;
    let hold = 0, frame = 0, time = 0;

    const update = () => {
      if (Math.abs(held.lastX - held.x) > 3) held.moved = true;
      if (!held.moved) return;
      const dates = changed(row, part, Math.round(dayAt(held.lastX) - held.day), now);
      if (!editing.current || !same(editing.current, dates)) preview(row, part, dates);
    };
    // While it's held: near an edge the chart scrolls on, and grows once it runs out of days.
    const tick = (at: number) => {
      const passed = Math.min(50, at - (time || at)), rect = box.getBoundingClientRect(), left = rect.left + name, right = rect.left + box.clientWidth, zone = Math.min(56, (right - left) / 5);
      time = at;
      const push = held.lastX > held.x + 3 ? Math.max(0, held.lastX - (right - zone)) : held.lastX < held.x - 3 ? Math.min(0, held.lastX - (left + zone)) : 0;
      if (push) {
        const room = push > 0 ? box.scrollWidth - box.clientWidth - box.scrollLeft : box.scrollLeft;
        if (room < width) setSeen(current => (push > 0 ? { ...current, to: Math.min(now + 730, Math.max(current.to, (origin.current ?? start) + Math.round((box.scrollWidth - name) / width) - 1) + 7) } : { ...current, from: Math.max(now - 365, Math.min(current.from, origin.current ?? start) - 7) }));
        box.scrollLeft += Math.sign(push) * Math.ceil(Math.min(1, Math.abs(push) / zone) * passed * 0.45);
      }
      update();
      const label = tip.current;
      if (label) {
        const half = label.offsetWidth / 2 + 8, top = button.getBoundingClientRect().top;
        label.style.transform = `translate(${Math.round(Math.max(half, Math.min(window.innerWidth - half, held.lastX)))}px,${Math.round(Math.max(8, top - 34))}px) translateX(-50%)`;
      }
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      window.clearTimeout(hold);
      held.active = true;
      dragged.current = true;
      try { button.setPointerCapture(held.pointer); } catch { /* already let go */ }
      preview(row, part, datesOf(row));
      frame = requestAnimationFrame(tick);
    };
    const finish = (keep: boolean) => {
      held.stop();
      if (held.active) settle(row, keep);
    };
    const move = (moved: globalThis.PointerEvent) => {
      if (moved.pointerId !== held.pointer) return;
      held.lastX = moved.clientX;
      if (!touch && !(moved.buttons & 1)) return finish(false); // let go outside the window
      if (held.active) return;
      if (touch) { if (Math.hypot(moved.clientX - held.x, moved.clientY - held.y) > 9) held.stop(); }
      else if (Math.abs(moved.clientX - held.x) > 3) begin();
    };
    const up = (ended: globalThis.PointerEvent) => {
      if (ended.pointerId !== held.pointer) return;
      if (held.active) { held.lastX = ended.clientX; update(); }
      finish(true);
    };
    const cancel = (ended: globalThis.PointerEvent) => { if (ended.pointerId === held.pointer) finish(false); };
    const key = (pressed: globalThis.KeyboardEvent) => {
      if (pressed.key !== 'Escape' || !held.active) return;
      pressed.preventDefault();
      pressed.stopImmediatePropagation();
      finish(false);
    };
    const held: Grab = {
      task: row, part, pointer: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, day: dayAt(event.clientX), active: false, moved: false,
      stop() {
        window.clearTimeout(hold);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        grab.current = null;
      },
    };
    grab.current = held;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    if (touch) hold = window.setTimeout(begin, HOLD);
  }

  function open(event: MouseEvent, task: PlanTask) {
    if (dragged.current && event.detail) { dragged.current = false; return; }
    settleKeys();
    if (event.ctrlKey || event.metaKey) window.open(hrefOf(task), '_blank', 'noopener');
    else router.push(hrefOf(task));
  }

  // From the keyboard a run of presses is one change, saved shortly after the last (or on leaving the bar).
  function settleKeys(keep = true) {
    const run = keys.current;
    if (!run) return;
    window.clearTimeout(run.timer);
    keys.current = null;
    settle(run.task, keep);
  }

  function pressKey(event: KeyboardEvent, row: PlanTask) {
    if (grab.current) return;
    if (event.key === 'Escape' && keys.current) { event.preventDefault(); event.stopPropagation(); return settleKeys(false); }
    if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || event.altKey || event.metaKey) return;
    event.preventDefault();
    const part: Part = event.shiftKey ? 'due' : event.ctrlKey ? 'start' : 'move';
    if (keys.current && keys.current.task.id !== row.id) settleKeys();
    // Presses can come faster than the page draws, so each builds on the last one, not on what's drawn.
    const from = { ...row, ...(keys.current && editing.current ? datesOf(editing.current) : null) };
    const dates = changed(from, part, event.key === 'ArrowRight' ? 1 : -1, now), after = { ...row, ...dates };
    window.clearTimeout(keys.current?.timer);
    keys.current = { task: keys.current?.task ?? row, timer: window.setTimeout(() => settleKeys(), 900) };
    preview(row, part, dates);
    setSpoken(datesText(after, now));
    requestAnimationFrame(() => {
      const box = scroller.current;
      if (!box) return;
      const { width, name } = sizes(box), span = spanOf(after, now), day = part === 'due' || (part === 'move' && event.key === 'ArrowRight') ? span.to : span.from;
      const x = (day - (origin.current ?? start)) * width, room = box.clientWidth - name;
      if (x < box.scrollLeft) box.scrollLeft = x - width;
      else if (x + width * 2 > box.scrollLeft + room) box.scrollLeft = x + width * 2 - room;
    });
  }

  // Listeners that outlive a drawing of the page call the newest version of these.
  const latest = useRef({ undo, settleKeys });
  latest.current = { undo, settleKeys };
  useEffect(() => {
    const box = scroller.current;
    // Holding a bar must stop the page scrolling under the finger, and only a listener like this one can.
    const still = (event: TouchEvent) => { if (grab.current?.active && event.cancelable) event.preventDefault(); };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey || !(event.ctrlKey || event.metaKey) || grab.current) return;
      if ((event.target as HTMLElement).closest?.('input:not([type=checkbox]),textarea,select,[contenteditable]')) return;
      latest.current.settleKeys();
      if (!lastMove.current) return;
      event.preventDefault();
      latest.current.undo();
    };
    box?.addEventListener('touchmove', still, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      box?.removeEventListener('touchmove', still);
      window.removeEventListener('keydown', key);
      grab.current?.stop();
      latest.current.settleKeys();
    };
  }, []);

  function bar(task: PlanTask) {
    const { from, to } = spanOf(task, now), until = task.finished ? number(task.finished) : to, late = !task.done && Boolean(task.due) && number(task.due) < now, active = edit?.id === task.id;
    const first = Math.max(start, Math.min(from, until)), last = Math.min(end, Math.max(until, first));
    const kind = task.done ? 'is-done' : task.started ? 'is-started' : 'is-waiting';
    const note = active && keys.current ? datesText(task, now) : task.finished ? `Finished ${short(task.finished)}` : late ? `${plural(now - number(task.due), 'day')} late` : task.due === today ? 'Due today' : task.due ? `Due ${short(task.due)}` : 'No due date';
    const place = { '--from': first - start, '--span': last - first + 1, '--late': now - last, '--colour': task.colour } as CSSProperties;
    const shape = <span className={`tl-bar ${kind}${!task.due && !task.done ? ' is-open' : ''}`} />;
    return (
      <>
        {task.done ? <span className="tl-task" style={place}>{shape}</span> : (
          <button
            type="button" className={`tl-task is-loose${active ? ' is-active' : ''}`} style={place} title={active ? undefined : datesText(task, now)}
            aria-label={`${task.title}: ${datesText(task, now)}${late ? `, ${plural(now - number(task.due), 'day')} late` : ''}`} aria-describedby="tl-keys"
            onPointerDown={event => press(event, task)} onClick={event => open(event, task)} onKeyDown={event => pressKey(event, task)} onBlur={() => settleKeys()}
            onContextMenu={event => { if (grab.current) event.preventDefault(); }}
          >
            {shape}
            {late && <span className="tl-bar is-late" />}
            {from >= start && <span className="tl-end is-start" data-part="start" />}
            {to <= end && <span className="tl-end is-due" data-part="due" />}
          </button>
        )}
        <span className={`tl-note${late ? ' is-late' : ''}`} style={{ '--at': (late ? now : last) - start + 1 } as CSSProperties}>{note}</span>
      </>
    );
  }

  const active = edit && tasks.find(task => task.id === edit.id), picked = active ? spanOf(active, now) : null;

  return (
    <>
      <div className="tl-tools">
        <label className={`tk-person${person === null ? '' : ' is-on'}`}>
          <AdminIcon name="user" /><span className="visually-hidden">Show tasks for</span>
          <select value={person === null ? 'all' : `p:${person}`} onChange={event => setPerson(event.target.value === 'all' ? null : event.target.value.slice(2))}>
            <option value="all">Everyone</option>
            {names.map(name => <option key={name} value={`p:${name}`}>{name || 'Nobody yet'}</option>)}
          </select>
        </label>
        <label className={`tk-person${project ? ' is-on' : ''}`}>
          <AdminIcon name="folder" /><span className="visually-hidden">Show one project</span>
          <select value={project} onChange={event => setProject(Number(event.target.value))}>
            <option value={0}>All projects</option>
            {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="ob-check tl-check"><input type="checkbox" checked={finished} onChange={event => setFinished(event.target.checked)} /> Finished in the last two weeks</label>
        <ul className="tl-key" aria-label="Colours">
          <li><i className="is-waiting" />To do</li><li><i className="is-started" />In progress</li><li><i className="is-late" />Late</li>
        </ul>
      </div>
      <p className="tl-hint"><span>Drag a bar to move it, or drag its ends to change the start or due date.</span><span>Press and hold a bar to move it, or hold one of its ends to change that date.</span></p>
      <p id="tl-keys" className="visually-hidden">Press Enter to open the task. The left and right arrow keys move it a day; with Shift they change the due date, and with Ctrl the start. Escape puts it back, and Ctrl+Z undoes the last change.</p>

      <div className={`tl${edit ? ` is-editing is-${edit.part}` : ''}`} ref={scroller} role="region" aria-label="Timeline, scrolls sideways" tabIndex={0} style={{ '--days': days.length, '--today': now - start } as CSSProperties}>
        <div className="tl-in">
          <div className="tl-head" aria-hidden="true">
            <span className="tl-name" />
            <div className="tl-scale">
              {months.map((n, i) => <b key={n} style={{ '--at': n - start, '--span': (months[i + 1] ?? end + 1) - n } as CSSProperties}><span>{show(n, { month: 'long' })}</span></b>)}
              {days.map(n => <i key={n} className={n === now ? 'is-today' : picked && n >= picked.from && n <= picked.to ? 'is-picked' : ''} style={{ '--at': n - start } as CSSProperties}><small>{show(n, { weekday: 'narrow' })}</small>{show(n, { day: 'numeric' })}</i>)}
            </div>
          </div>
          {days.filter(n => [0, 6].includes(new Date(n * DAY).getUTCDay())).map(n => <span key={n} className="tl-off" style={{ '--at': n - start } as CSSProperties} aria-hidden="true" />)}
          <span className="tl-today" aria-hidden="true" />

          {groups.map(({ name, rows }) => {
            const open = rows.filter(task => !task.done), late = open.filter(task => task.due && task.due < today).length;
            return (
              <section key={name} className="tl-group" aria-label={name || 'Nobody yet'}>
                <h2>
                  <span className="tl-name"><span className="tk-avatar" aria-hidden="true">{name ? initials(name) : '?'}</span><span><b>{name || 'Nobody yet'}</b><small>{open.length ? `${open.length} open` : 'Nothing open'}{late ? <em>, {late} late</em> : null}</small></span></span>
                </h2>
                <ul>
                  {rows.map(task => (
                    <li key={task.id} className={edit?.id === task.id ? 'is-active' : ''}>
                      <Link href={hrefOf(task)} prefetch={false} title={`${task.title}\n${task.project}${task.under ? `, under “${task.under}”` : ''}\n${task.column}. Added ${short(task.added)}`}>
                        <span className="tl-name"><i style={{ background: task.colour }} aria-hidden="true" /><span><b>{task.title}</b><small>{task.project}</small></span></span>
                      </Link>
                      <div className="tl-track">{bar(task)}</div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {!groups.length && <p className="tl-none">No open tasks here.</p>}
        </div>
      </div>

      {active && picked && !keys.current && <span className="tl-tip" ref={tip} aria-hidden="true">{datesText(active, now)}{active.due && <small>{plural(picked.to - picked.from + 1, 'day')}</small>}</span>}
      {message && (
        <div className={`tl-toast${message.failed ? ' is-failed' : ''}`}>
          <p>{message.text}</p>
          {message.undo && <button type="button" className="tk-link-button" onClick={undo}>Undo</button>}
          <button type="button" className="tk-icon-button" aria-label="Close this message" onClick={() => setMessage(null)}><AdminIcon name="close" /></button>
        </div>
      )}
      <p className="visually-hidden" role="status">{spoken}</p>
    </>
  );
}
