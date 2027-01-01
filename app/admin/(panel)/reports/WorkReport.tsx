'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { saveRateAction } from '../../report-actions';
import { updateTaskAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import ReportPaper from './ReportPaper';
import { amountFor, dayText, exactMoney, MAX_RATE, periodText, reportCsv, reportCurrencies, totals, type ReportColumns, type ReportLine } from '@/lib/report-sums';
import { hoursOf, hoursText, readHours } from '@/lib/task-meta';
import type { ReportProject, ReportTask } from '@/lib/work-report';

// A project's work report: choose the days, check the hours, untick what isn't for the client, then save it
// as a PDF (the browser's own print to PDF, of the page drawn by ReportPaper) or a CSV.

export type Range = { key: 'month' | 'last' | '30' | 'all' | 'days'; from: string; to: string };

const ranges: { key: Range['key']; label: string }[] = [{ key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: '30', label: 'Last 30 days' }, { key: 'all', label: 'All time' }];
const OPTIONS = 'sq-report-columns';

function HoursCell({ task, onSave }: { task: ReportTask; onSave: (minutes: number | null) => Promise<boolean> }) {
  const shown = task.minutes === null ? '' : hoursText(task.minutes);
  const [draft, setDraft] = useState(shown);
  const [wrong, setWrong] = useState('');
  useEffect(() => setDraft(shown), [shown]);
  async function settle() {
    if (draft.trim() === shown) { setWrong(''); return; }
    const minutes = readHours(draft);
    if (minutes === undefined) { setWrong('Type hours, such as 2.5'); return; }
    setWrong(await onSave(minutes) ? '' : 'Not saved. Try again');
  }
  return (
    <div className="wr-hours">
      <input value={draft} inputMode="decimal" maxLength={12} placeholder="–" autoComplete="off" aria-label={`Hours for ${task.title}`} aria-invalid={Boolean(wrong) || undefined}
        className={task.minutes === null && !task.childMinutes ? 'is-missing' : undefined}
        onChange={event => setDraft(event.target.value)} onBlur={() => void settle()} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      {wrong ? <small className="is-wrong" role="alert">{wrong}</small> : (
        <>
          {task.childMinutes > 0 && <small>+ {hoursText(task.childMinutes)} in child tasks</small>}
          {task.estimated && <small className="is-estimate">Estimate <button type="button" className="tk-link-button" onClick={() => void onSave(task.minutes)}>It’s right</button></small>}
        </>
      )}
    </div>
  );
}

export default function WorkReport({ projects, project, range, tasks: saved, today }: { projects: ReportProject[]; project: ReportProject; range: Range; tasks: ReportTask[]; today: string }) {
  const router = useRouter();
  const id = useId();
  const [tasks, setTasks] = useState(saved);
  const [left, setLeft] = useState<number[]>([]); // the ones unticked
  const [view, setView] = useState<'check' | 'report'>('check');
  const [client, setClient] = useState('');
  const [rate, setRate] = useState(project.rate);
  const [rateDraft, setRateDraft] = useState(project.rate === null ? '' : String(project.rate / 100));
  const [currency, setCurrency] = useState(project.currency);
  const [rateWrong, setRateWrong] = useState('');
  const [want, setWant] = useState<ReportColumns>({ notes: true, people: false, hours: true, cost: true });
  const [days, setDays] = useState({ from: range.from, to: range.to });

  // What you chose to show last time, on this device.
  useEffect(() => {
    try { setWant(current => ({ ...current, ...JSON.parse(localStorage.getItem(OPTIONS) ?? '{}') })); } catch { /* not kept */ }
  }, []);
  function show(key: keyof ReportColumns, on: boolean) {
    const next = { ...want, [key]: on };
    setWant(next);
    try { localStorage.setItem(OPTIONS, JSON.stringify(next)); } catch { /* private browsing */ }
  }

  const go = (query: Record<string, string>) => router.push(`/admin/reports?${new URLSearchParams(query)}`);
  const here = (key: Range['key']) => `/admin/reports?${new URLSearchParams({ project: String(project.id), range: key })}`;

  const timeOf = (task: ReportTask) => (task.minutes === null && !task.childMinutes ? null : (task.minutes ?? 0) + task.childMinutes);
  const chosen = tasks.filter(task => !left.includes(task.id));
  const columns: ReportColumns = { ...want, cost: want.cost && rate !== null };
  const lines: ReportLine[] = chosen.map(task => {
    const minutes = timeOf(task);
    return { id: task.id, day: task.day, title: task.title, notes: task.notes, person: task.person, hours: minutes === null ? null : hoursOf(minutes), amount: amountFor(minutes, rate) };
  });
  const sum = totals(lines);
  const dated = chosen.map(task => task.day).filter(Boolean);
  const period = range.key === 'all' ? (dated.length ? periodText(dated[0], dated[dated.length - 1]) : '') : periodText(range.from, range.to);
  const missing = chosen.filter(task => timeOf(task) === null).length;
  const estimates = chosen.filter(task => task.estimated || task.childEstimated).length;

  async function saveHours(task: ReportTask, minutes: number | null): Promise<boolean> {
    const ok = await updateTaskAction(task.id, { minutes }).catch(() => false);
    if (ok) setTasks(current => current.map(item => (item.id === task.id ? { ...item, minutes, estimated: false } : item)));
    return ok;
  }

  async function saveRate(typed: string, unit: string) {
    const clean = typed.replace(/[£€$,\s]/g, '');
    const pence = clean ? Math.round(Number(clean) * 100) : null;
    if (pence !== null && !(pence >= 0 && pence <= MAX_RATE)) { setRateWrong('Type a number, such as 45 or 45.50.'); return; }
    setRateWrong('');
    setRate(pence);
    if (pence === rate && unit === currency) return;
    setCurrency(unit);
    if (!(await saveRateAction(project.id, pence, unit).catch(() => false))) setRateWrong('The rate is used here, but couldn’t be kept for next time.');
  }

  const fileName = `${project.name} work report${period ? `, ${period}` : ''}`.replace(/[\\/:*?"<>|]+/g, ' ').trim();

  function savePdf() {
    // The browser offers the page's title as the file name.
    const title = document.title;
    document.title = fileName;
    window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    window.print();
  }

  function saveCsv() {
    const url = URL.createObjectURL(new Blob(['\ufeff', reportCsv(lines, columns, currency)], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `${fileName}.csv` });
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="wr" data-view={view}>
      <div className="wr-tools">
        <div className="ds-card wr-setup">
          <div className="field">
            <label htmlFor={`${id}-project`}>Project</label>
            <select id={`${id}-project`} value={project.id} onChange={event => go({ project: event.target.value, ...(range.key === 'days' ? { from: range.from, to: range.to } : { range: range.key }) })}>
              {projects.map(item => <option key={item.id} value={item.id}>{item.name}{item.finished ? ` (${item.finished} finished)` : ''}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-rate`}>Hourly rate</label>
            <div className="wr-rate">
              <input id={`${id}-rate`} value={rateDraft} inputMode="decimal" maxLength={12} placeholder="None" autoComplete="off" aria-invalid={Boolean(rateWrong) || undefined} aria-describedby={`${id}-rate-note`}
                onChange={event => setRateDraft(event.target.value)} onBlur={() => void saveRate(rateDraft, currency)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
              <select aria-label="Currency" value={currency} onChange={event => void saveRate(rateDraft, event.target.value)}>{reportCurrencies.map(item => <option key={item}>{item}</option>)}</select>
            </div>
            <p id={`${id}-rate-note`} className={rateWrong ? 'field-error' : 'field-hint'} role={rateWrong ? 'alert' : undefined}>{rateWrong || 'Kept for this project.'}</p>
          </div>
          <div className="field">
            <label htmlFor={`${id}-client`}>Prepared for <span className="optional">Optional</span></label>
            <input id={`${id}-client`} value={client} maxLength={80} placeholder="Client’s name" autoComplete="off" onChange={event => setClient(event.target.value)} />
          </div>
          <div className="wr-when">
            <nav className="kind-tabs" aria-label="Finished">
              {ranges.map(item => <Link key={item.key} href={here(item.key)} aria-current={range.key === item.key ? 'page' : undefined}>{item.label}</Link>)}
            </nav>
            <form onSubmit={event => { event.preventDefault(); if (days.from && days.to) go({ project: String(project.id), from: days.from < days.to ? days.from : days.to, to: days.from < days.to ? days.to : days.from }); }}>
              <label><span>From</span><input type="date" value={days.from} required min="2000-01-01" max="2099-12-31" onChange={event => setDays({ ...days, from: event.target.value })} /></label>
              <label><span>to</span><input type="date" value={days.to} required min="2000-01-01" max="2099-12-31" onChange={event => setDays({ ...days, to: event.target.value })} /></label>
              <button type="submit" className="admin-button is-small">Show</button>
            </form>
          </div>
        </div>

        {tasks.length > 0 && (
          <div className="wr-bar">
            <div className="wr-views" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'check'} onClick={() => setView('check')}>Check the hours</button>
              <button type="button" aria-pressed={view === 'report'} onClick={() => setView('report')}>The report</button>
            </div>
            <fieldset className="wr-show">
              <legend>Show</legend>
              {([['notes', 'Details'], ['people', 'Who'], ['hours', 'Hours'], ['cost', 'Cost']] as const).map(([key, label]) => (
                <label key={key} title={key === 'cost' && rate === null ? 'Type an hourly rate first' : undefined}><input type="checkbox" checked={columns[key]} disabled={key === 'cost' && rate === null} onChange={event => show(key, event.target.checked)} /> {label}</label>
              ))}
            </fieldset>
            <div className="wr-save">
              <button type="button" className="ds-copy" onClick={saveCsv} disabled={!lines.length}><AdminIcon name="sheet" /> CSV</button>
              <button type="button" className="button is-small" onClick={savePdf} disabled={!lines.length}>Save as PDF</button>
            </div>
          </div>
        )}
      </div>

      {!tasks.length && (
        <div className="ds-card ds-empty wr-empty">
          <p>Nothing was finished on {project.name} {range.key === 'all' ? 'yet' : 'in these days'}.</p>
          {range.key !== 'all' && project.finished > 0 && <Link href={here('all')}>Show all {project.finished} finished tasks</Link>}
        </div>
      )}

      {tasks.length > 0 && view === 'check' && (
        <section className="ds-card wr-check" aria-label="Finished tasks">
          {(missing > 0 || estimates > 0) && (
            <p className="wr-warn"><AdminIcon name="alert" /> <span>{missing > 0 && `${missing} ${missing === 1 ? 'task has' : 'tasks have'} no hours. `}{estimates > 0 && `${estimates} ${estimates === 1 ? 'task has' : 'tasks have'} hours an AI estimated. `}Check before you bill.</span></p>
          )}
          <table>
            <thead><tr><th scope="col"><span className="visually-hidden">In the report</span></th><th scope="col">Finished</th><th scope="col">Task</th><th scope="col">Hours</th>{rate !== null && <th scope="col" className="is-number">Amount</th>}</tr></thead>
            <tbody>
              {tasks.map(task => {
                const on = !left.includes(task.id);
                return (
                  <tr key={task.id} className={on ? undefined : 'is-left'}>
                    <td><input type="checkbox" checked={on} aria-label={`Put “${task.title}” in the report`} onChange={event => setLeft(current => (event.target.checked ? current.filter(item => item !== task.id) : [...current, task.id]))} /></td>
                    <td className="wr-day">{dayText(task.day) || '–'}</td>
                    <td><Link href={`/admin/tasks?project=${project.id}&task=${task.id}`}>{task.title}</Link>{task.person && <small>{task.person}</small>}</td>
                    <td><HoursCell task={task} onSave={minutes => saveHours(task, minutes)} /></td>
                    {rate !== null && <td className="is-number">{timeOf(task) === null ? '–' : exactMoney(amountFor(timeOf(task), rate) ?? 0, currency)}</td>}
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><th scope="row" colSpan={3}>{lines.length} of {tasks.length} in the report</th><td>{sum.hours} hours</td>{rate !== null && <td className="is-number">{exactMoney(sum.amount, currency)}</td>}</tr></tfoot>
          </table>
        </section>
      )}

      {/* Always here, so the PDF is the same whichever view is open. */}
      {lines.length > 0 && <ReportPaper project={project.name} client={client.trim()} period={period} today={today} lines={lines} columns={columns} rate={rate} currency={currency} />}
    </div>
  );
}
