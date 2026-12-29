'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { saveSignoffAction, startSignoffAction, writeSignoffAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import type { Signoff, SignoffFacts, SignoffScope } from '@/lib/signoff';
import { longDay, SignoffCounts, SignoffLists, signoffText } from './SignoffReport';
import { AutoTextarea, Modal } from './task-ui';

// "Sign off": the end-of-day report. It reads the day from the board, asks why anything due isn't done,
// has Claude write the summary, and saves it once the person has checked it. `leads` can also report on
// the whole team; `team` starts there (the shared Admin login has no tasks of its own).

type Step = 'loading' | 'ask' | 'writing' | 'check' | 'saving' | 'saved' | 'failed';

export default function SignOff({ leads, team }: { leads: boolean; team: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('loading');
  const [scope, setScope] = useState<SignoffScope>(team ? 'team' : 'mine');
  const [facts, setFacts] = useState<SignoffFacts | null>(null);
  const [saved, setSaved] = useState<Signoff | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [summary, setSummary] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const run = useRef(0); // answers that arrive after closing, or after switching scope, are ignored
  const titleId = useId();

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
      setReasons(Object.fromEntries(reply.facts.due.map(task => [task.id, task.reason])));
      setStep('ask');
    } catch {
      if (mine === run.current) setStep('failed');
    }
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
    } catch {
      if (mine !== run.current) return;
      setMessage('It couldn’t be saved. Your summary is still here, so try again.');
      setStep('check');
    }
  }

  function close() {
    run.current += 1;
    setOpen(false);
  }

  const busy = step === 'writing' || step === 'saving';
  return (
    <>
      <button type="button" className="tk-tool so-open" onClick={() => { setOpen(true); void start(scope); }}><AdminIcon name="signoff" /> Sign off</button>
      <Modal open={open} onClose={close} labelledBy={titleId} className="so-modal">
        <header className="so-head">
          <div>
            <h2 id={titleId}>{step === 'saved' ? 'Signed off' : 'Sign off the day'}</h2>
            <p className="tk-quiet">{facts ? longDay(facts.day) : 'Reading the board…'}</p>
          </div>
          <button type="button" className="tk-icon-button" onClick={close} aria-label="Close"><AdminIcon name="close" /></button>
        </header>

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
                <p className="tk-quiet">{scope === 'mine' ? 'Each task that was due needs a short reason.' : 'Add a reason where you know it.'} It’s saved as a comment on the task too.</p>
                {facts.due.map(task => (
                  <label key={task.id}>
                    <span>{task.title}</span>
                    <small>{[task.project, scope === 'team' ? task.assignee || 'Nobody' : '', task.due < facts.day ? 'Overdue' : 'Due today'].filter(Boolean).join(' · ')}</small>
                    <input type="text" value={reasons[task.id] ?? ''} maxLength={400} minLength={scope === 'mine' ? 3 : undefined} required={scope === 'mine'} disabled={busy} placeholder="e.g. Waiting for the client’s logo" onChange={event => setReasons({ ...reasons, [task.id]: event.target.value })} />
                  </label>
                ))}
              </fieldset>
            )}
            <label className="so-extra">
              <span>Anything to add? <i>Optional</i></span>
              <AutoTextarea value={note} rows={2} maxLength={1000} disabled={busy} placeholder="Calls, meetings, anything that isn’t on the board" onChange={event => setNote(event.target.value)} />
            </label>
            {message && <p className="field-error" role="alert">{message}</p>}
            <div className="so-actions">
              <button type="submit" className="button is-small" disabled={busy}>{busy ? 'Writing your report…' : 'Write my report'} <AdminIcon name="sparkles" /></button>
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
              {step !== 'saved' && <button type="button" className="tk-text-button" disabled={busy} onClick={() => { setMessage(''); setStep('ask'); }}>Back</button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
