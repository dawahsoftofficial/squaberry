'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { finishTaskAction, saveSignoffAction, startSignoffAction, writeSignoffAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import type { Signoff, SignoffFacts, SignoffScope } from '@/lib/signoff';
import { longDay, SignoffCounts, SignoffLists, signoffText } from './SignoffReport';
import { AutoTextarea, Modal } from './task-ui';

// "Sign off": the end-of-day report. It reads the day from the board, asks why anything due isn't done,
// has Claude write the summary, and saves it once the person has checked it. `leads` can also report on
// the whole team; `team` starts there (the shared Admin login has no tasks of its own).
// The AI manager's chat shows the same steps (SignOffSteps) under its answer to "Can I sign off?".

type Step = 'loading' | 'ask' | 'writing' | 'check' | 'saving' | 'saved' | 'failed';

type StepsProps = {
  leads: boolean;
  team: boolean;
  head: (title: string, facts: SignoffFacts | null) => ReactNode;
  /** Reasons already given in the chat, and where to keep the ones typed here. */
  given?: Record<string, string>;
  onReasons?: (reasons: Record<string, string>) => void;
  onSigned?: (report: string) => void;
  onLoaded?: () => void;
};

/** Reads the day when it appears, so it's always up to date. */
export function SignOffSteps({ leads, team, head, given, onReasons, onSigned, onLoaded }: StepsProps) {
  const [step, setStep] = useState<Step>('loading');
  const [scope, setScope] = useState<SignoffScope>(team ? 'team' : 'mine');
  const [facts, setFacts] = useState<SignoffFacts | null>(null);
  const [saved, setSaved] = useState<Signoff | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [summary, setSummary] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [finishing, setFinishing] = useState<number | null>(null);
  // Told once, after the report has been drawn, so the chat can scroll to it.
  const shown = useRef(false);
  useEffect(() => { if (step !== 'loading' && !shown.current) { shown.current = true; onLoaded?.(); } }, [step, onLoaded]);
  const run = useRef(0); // answers that arrive after closing, or after switching scope, are ignored
  useEffect(() => {
    void start(scope);
    return () => { run.current += 1; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function changeReasons(next: Record<string, string>) {
    setReasons(next);
    onReasons?.(next);
  }

  async function start(next: SignoffScope) {
    const mine = ++run.current;
    setScope(next);
    setStep('loading');
    setMessage('');
    setCopied(false);
    try {
      const reply = await startSignoffAction(next);
      if (mine !== run.current) return;
      setFacts(reply.facts);
      setSaved(reply.saved);
      setNote(reply.facts.note);
      setReasons(current => Object.fromEntries(reply.facts.due.map(task => [task.id, current[task.id] || given?.[task.id] || task.reason])));
      setStep('ask');
    } catch {
      if (mine === run.current) setStep('failed');
    }
  }

  /** It was finished but not moved on the board: do that, then read the day again. */
  async function finish(id: number) {
    setFinishing(id);
    try {
      await finishTaskAction(id);
      const kept = note;
      await start(scope);
      setNote(kept);
    } catch {
      setMessage('That task couldn’t be marked as done. Try again.');
    }
    setFinishing(null);
  }

  async function write() {
    const mine = ++run.current;
    setStep('writing');
    setMessage('');
    try {
      const reply = await writeSignoffAction(scope, { reasons, note });
      if (mine !== run.current) return;
      if (reply.facts) setFacts(reply.facts);
      if (reply.error || reply.summary === undefined) { setMessage(reply.error ?? 'That didn’t work. Try again.'); setStep('ask'); return; }
      setSummary(reply.summary);
      setMessage(reply.notice ?? '');
      setStep('check');
    } catch {
      if (mine !== run.current) return;
      setMessage('That didn’t work. Check your connection and try again.');
      setStep('ask');
    }
  }

  async function save() {
    const mine = ++run.current;
    setStep('saving');
    setMessage('');
    try {
      const reply = await saveSignoffAction(scope, { reasons, note }, summary);
      if (mine !== run.current) return;
      if (reply.error) { setMessage(reply.error); setStep('check'); return; }
      setStep('saved');
      if (facts) onSigned?.(signoffText(facts, summary));
    } catch {
      if (mine !== run.current) return;
      setMessage('It couldn’t be saved. Your summary is still here, so try again.');
      setStep('check');
    }
  }

  const busy = step === 'writing' || step === 'saving' || finishing !== null;
  return (
    <>
        {head(step === 'saved' ? 'Signed off' : 'Sign off the day', facts)}

        {leads && step !== 'saved' && (
          <div className="so-scope" role="group" aria-label="Whose work">
            {(['mine', 'team'] as const).map(value => (
              <button key={value} type="button" aria-pressed={scope === value} disabled={busy} onClick={() => { if (scope !== value) void start(value); }}>{value === 'mine' ? 'My work' : 'Whole team'}</button>
            ))}
          </div>
        )}

        {step === 'loading' && <p className="tk-quiet" role="status">Reading today’s tasks…</p>}
        {step === 'failed' && <p className="field-error" role="alert">Today’s tasks couldn’t be loaded. <button type="button" className="tk-text-button" onClick={() => void start(scope)}>Try again</button></p>}

        {facts && (step === 'ask' || step === 'writing') && (
          <form className="so-form" onSubmit={event => { event.preventDefault(); void write(); }}>
            <SignoffCounts facts={facts} />
            {saved && <p className="so-note">You signed off today at {new Date(saved.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Signing off again replaces that report.</p>}
            {facts.due.length > 0 && (
              <fieldset className="so-reasons">
                <legend>Why {facts.due.length === 1 ? 'isn’t this' : 'aren’t these'} done?</legend>
                <p className="tk-quiet">{scope === 'mine' ? 'Each task that was due needs a short reason.' : 'Add a reason where you know it.'} It’s saved as a comment on the task too. If one is finished, press Done.</p>
                {facts.due.map(task => (
                  <div className="so-reason" key={task.id}>
                  <label>
                    <span>{task.title}</span>
                    <small>{[task.project, scope === 'team' ? task.assignee || 'Nobody' : '', task.due < facts.day ? 'Overdue' : 'Due today'].filter(Boolean).join(' · ')}</small>
                    <input type="text" value={reasons[task.id] ?? ''} maxLength={400} minLength={scope === 'mine' ? 3 : undefined} required={scope === 'mine'} disabled={busy} placeholder="e.g. Waiting for the client’s logo" onChange={event => changeReasons({ ...reasons, [task.id]: event.target.value })} />
                  </label>
                  <button type="button" className="tk-next-assign" aria-label={`Mark “${task.title}” as done`} disabled={busy} onClick={() => void finish(task.id)}>{finishing === task.id ? 'Saving…' : 'Done'}</button>
                  </div>
                ))}
              </fieldset>
            )}
            <label className="so-extra">
              <span>Anything to add? <i>Optional</i></span>
              <AutoTextarea value={note} rows={2} maxLength={1000} disabled={busy} placeholder="Calls, meetings, anything that isn’t on the board" onChange={event => setNote(event.target.value)} />
            </label>
            {message && <p className="field-error" role="alert">{message}</p>}
            <div className="so-actions">
              <button type="submit" className="button is-small" disabled={busy}>{step === 'writing' ? 'Writing your report…' : 'Write my report'} <AdminIcon name="sparkles" /></button>
              <Link href="/admin/tasks/reports" className="tk-text-button">Past reports</Link>
            </div>
          </form>
        )}

        {facts && (step === 'check' || step === 'saving' || step === 'saved') && (
          <div className="so-form">
            <SignoffCounts facts={facts} />
            {step === 'saved' ? <p className="so-summary">{summary}</p> : (
              <label className="so-extra">
                <span>Summary <i>Change anything that isn’t right</i></span>
                <AutoTextarea value={summary} maxLength={6000} rows={5} disabled={busy} onChange={event => setSummary(event.target.value)} />
              </label>
            )}
            {message && <p className={step === 'check' && summary ? 'so-note' : 'field-error'} role="alert">{message}</p>}
            <SignoffLists facts={facts} />
            <div className="so-actions">
              {step === 'saved'
                ? <Link href="/admin/tasks/reports" className="button is-small">See all reports</Link>
                : <button type="button" className="button is-small" disabled={busy || !summary.trim()} onClick={() => void save()}>{step === 'saving' ? 'Saving…' : 'Sign off'} <AdminIcon name="check" /></button>}
              <button type="button" className="tk-text-button" onClick={() => { void navigator.clipboard.writeText(signoffText(facts, summary)).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy report'}</button>
              <WhatsAppReport report={signoffText(facts, summary)} />
              {step !== 'saved' && <button type="button" className="tk-text-button" disabled={busy} onClick={() => { setMessage(''); setStep('ask'); }}>Back</button>}
            </div>
          </div>
        )}
    </>
  );
}

const WhatsAppReport = ({ report }: { report: string }) => <a className="tk-text-button" href={`https://wa.me/?text=${encodeURIComponent(report)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>;

/** A report signed off earlier in the chat. */
export function SignedReport({ report }: { report: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="tk-chat-signoff is-signed">
      <h3>Signed off</h3>
      <p className="so-summary">{report}</p>
      <div className="so-actions">
        <button type="button" className="tk-text-button" onClick={() => { void navigator.clipboard.writeText(report).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy report'}</button>
        <WhatsAppReport report={report} />
        <Link href="/admin/tasks/reports" className="tk-text-button">All reports</Link>
      </div>
    </div>
  );
}

export default function SignOff({ leads, team }: { leads: boolean; team: boolean }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" className="tk-tool so-open" onClick={() => setOpen(true)}><AdminIcon name="signoff" /> Sign off</button>
      <Modal open={open} onClose={close} labelledBy={titleId} className="so-modal">
        <SignOffSteps leads={leads} team={team} head={(title, facts) => (
          <header className="so-head">
            <div>
              <h2 id={titleId}>{title}</h2>
              <p className="tk-quiet">{facts ? longDay(facts.day) : 'Reading the board…'}</p>
            </div>
            <button type="button" className="tk-icon-button" onClick={close} aria-label="Close"><AdminIcon name="close" /></button>
          </header>
        )} />
      </Modal>
    </>
  );
}
