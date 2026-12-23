'use client';

import { useEffect, useRef, useState } from 'react';
import { addSuggestedTasksAction, correctSpeechAction, deleteNoteAction, listNotesAction, saveNoteAction, suggestTasksAction } from '../../task-notes-actions';
import AdminIcon from '../AdminIcon';
import { AutoTextarea, Modal, timeAgo } from './task-ui';
import { useDictation } from './useDictation';
import { useRecorder } from './useRecorder';
import { MAX_NOTE_LENGTH } from '@/lib/task-meta';
import type { SuggestedTask } from '@/lib/task-ai';
import type { TaskNote } from '@/lib/task-notes';
import type { TaskProject } from '@/lib/tasks';

// The round button at the bottom right of the board: speak (or type) a note, let Claude turn it into
// tasks, check them, then add them. Notes are saved and can be turned into tasks later.

type Props = { projects: TaskProject[]; project: TaskProject; people: string[]; aiReady: boolean; voiceReady: boolean; onAdded: (message: string) => void };
type Draft = SuggestedTask & { key: number };

const LANGUAGE_KEY = 'sq-voice-language';
const languages = [
  { code: 'en-PK', label: 'English (Pakistan)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'ur-PK', label: 'Urdu' },
];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export default function VoiceNotes({ projects, project, people, aiReady, voiceReady, onAdded }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [noteId, setNoteId] = useState<number | null>(null);
  const [notes, setNotes] = useState<TaskNote[] | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState<'correcting' | 'thinking' | 'saving' | 'adding' | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [language, setLanguage] = useState('en-GB');
  const [seconds, setSeconds] = useState(0);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [asHeard, setAsHeard] = useState<string | null>(null);
  const nextKey = useRef(0);
  const take = useRef<{ before: string; guesses: string[] } | null>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const hear = (phrase: string, guesses: string[] = []) => {
    take.current?.guesses.push(...guesses);
    setText(current => `${current}${current && !/\s$/.test(current) ? ' ' : ''}${phrase}`.slice(0, MAX_NOTE_LENGTH));
  };
  // A proper transcription model when it's set up, otherwise the browser's own recogniser.
  const dictation = useDictation(hear);
  const recorder = useRecorder(project.id, (words, checked) => { hear(words); if (checked) take.current = null; });
  const speech = voiceReady
    ? { ...recorder, interim: '' }
    : { ...dictation, transcribing: false, canRetry: false, retry: () => undefined, level: undefined };
  const working = busy !== null || speech.transcribing;

  const shown = speech.interim ? `${text}${text && !/\s$/.test(text) ? ' ' : ''}${speech.interim}` : text;
  const reviewing = drafts !== null && drafts.length > 0;

  useEffect(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (languages.some(item => item.code === saved)) setLanguage(saved!);
    else if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Karachi') setLanguage('en-PK');
  }, []);
  useEffect(() => {
    if (!open || notes) return;
    listNotesAction().then(setNotes).catch(() => { setNotes([]); setMessage({ text: 'Saved notes couldn’t be loaded.', bad: true }); });
  }, [open, notes]);
  useEffect(() => {
    if (!speech.listening) return;
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds(current => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [speech.listening]);
  // When someone stops talking, Claude corrects the words just heard (not what was there before).
  useEffect(() => {
    const said = take.current;
    if (speech.listening || speech.transcribing || !said) return;
    const heard = text.slice(said.before.length).trim();
    if (!heard) return; // nothing yet: the microphone is still opening, or that try failed
    take.current = null;
    if (!aiReady) return;
    setBusy('correcting');
    correctSpeechAction(heard, said.guesses, said.before, project.id)
      .catch(() => null)
      .then(better => {
        setBusy(null);
        if (better === null) { setMessage({ text: 'These words couldn’t be checked, so they’re as they were heard.' }); return; }
        if (better === heard) return;
        setAsHeard(text);
        setText(`${said.before}${said.before && !/\s$/.test(said.before) ? ' ' : ''}${better}`.slice(0, MAX_NOTE_LENGTH));
      });
  }, [speech.listening, speech.transcribing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (reviewing) reviewRef.current?.focus(); }, [reviewing]);

  const keep = (note: TaskNote) => setNotes(current => [note, ...(current ?? []).filter(item => item.id !== note.id)].sort((a, b) => b.id - a.id));
  const startAgain = () => { setText(''); setAsHeard(null); setNoteId(null); setDrafts(null); };

  function close() {
    speech.stop();
    setOpen(false);
    setConfirming(null);
  }

  function record() {
    if (speech.listening) { speech.stop(); return; }
    setMessage(null);
    setAsHeard(null);
    take.current = { before: text, guesses: [] };
    void (voiceReady ? recorder.start() : dictation.start(language));
  }

  async function makeTasks(body: string, id: number | null) {
    setMessage(null);
    setBusy('thinking');
    try {
      const result = await suggestTasksAction(id, body, project.id);
      if (result.note) { keep(result.note); setNoteId(result.note.id); }
      if (result.error) setMessage({ text: result.error, bad: true });
      else if (!result.tasks.length) setMessage({ text: 'Claude found no work to do in this note. It’s saved below.' });
      else setDrafts(result.tasks.map(task => ({ ...task, key: nextKey.current++ })));
    } catch {
      setMessage({ text: 'Something went wrong. Check your connection and try again.', bad: true });
    }
    setBusy(null);
  }

  async function save() {
    setMessage(null);
    setBusy('saving');
    const note = await saveNoteAction(noteId, text, project.id).catch(() => null);
    setBusy(null);
    if (!note) { setMessage({ text: 'The note couldn’t be saved. Try again.', bad: true }); return; }
    keep(note);
    startAgain();
    setMessage({ text: 'Note saved.' });
  }

  async function add() {
    if (!drafts) return;
    const ready = drafts.filter(draft => draft.title.trim());
    if (!ready.length) return;
    setBusy('adding');
    const added = await addSuggestedTasksAction(noteId, ready.map(({ key: _key, ...task }) => task)).catch(() => 0);
    setBusy(null);
    if (!added) { setMessage({ text: 'The tasks couldn’t be added. Try again.', bad: true }); return; }
    const places = [...new Set(ready.map(task => projects.find(item => item.id === task.projectId)?.name).filter(Boolean))];
    setNotes(null); // their "tasks added" counts have changed
    startAgain();
    setMessage(null);
    setOpen(false);
    onAdded(`${plural(added, 'task')} added to ${places.join(', ')}.`);
  }

  async function removeNote(id: number) {
    setConfirming(null);
    setNotes(current => (current ?? []).filter(note => note.id !== id));
    if (noteId === id) setNoteId(null);
    await deleteNoteAction(id).catch(() => { setNotes(null); setMessage({ text: 'The note couldn’t be deleted.', bad: true }); });
  }

  const change = (key: number, fields: Partial<SuggestedTask>) => setDrafts(current => current && current.map(draft => (draft.key === key ? { ...draft, ...fields } : draft)));

  return (
    <>
      <button type="button" className="tk-voice-button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="Voice note" title="Voice note">
        <AdminIcon name="mic" />
      </button>

      <Modal open={open} onClose={close} labelledBy="voice-title" className="tk-modal-voice">
        <div className="tk-voice">
          <header className="tk-detail-head">
            <h2 id="voice-title" ref={reviewRef} tabIndex={-1}>{reviewing ? 'Check the tasks' : 'Voice note'}</h2>
            <button type="button" className="tk-icon-button" aria-label="Close" onClick={close}><AdminIcon name="close" /></button>
          </header>

          {reviewing ? (
            <>
              <p className="tk-quiet">Claude found {plural(drafts.length, 'task')} in your note. Change anything that isn’t right; nothing is added until you say so.</p>
              <ol className="tk-suggestions">
                {drafts.map((draft, index) => (
                  <li key={draft.key}>
                    <div className="tk-suggestion-head">
                      <AutoTextarea className="tk-suggestion-title" rows={1} value={draft.title} maxLength={200} aria-label={`Task ${index + 1}`} onChange={event => change(draft.key, { title: event.target.value.replace(/\n/g, ' ') })} />
                      <button type="button" className="tk-icon-button" aria-label={`Leave out “${draft.title}”`} title="Leave out" onClick={() => setDrafts(current => { const rest = (current ?? []).filter(item => item.key !== draft.key); return rest.length ? rest : null; })}><AdminIcon name="close" /></button>
                    </div>
                    <AutoTextarea className="tk-suggestion-notes" rows={1} value={draft.notes} maxLength={4000} placeholder="Add a description…" aria-label={`Description of task ${index + 1}`} onChange={event => change(draft.key, { notes: event.target.value })} />
                    <div className="tk-form-row">
                      <div className="field">
                        <label htmlFor={`v-project-${draft.key}`}>Project</label>
                        <select id={`v-project-${draft.key}`} value={draft.projectId} onChange={event => change(draft.key, { projectId: Number(event.target.value) })}>
                          {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor={`v-person-${draft.key}`}>Assign to</label>
                        <select id={`v-person-${draft.key}`} value={draft.assignee} onChange={event => change(draft.key, { assignee: event.target.value })}>
                          <option value="">Nobody yet</option>
                          {people.map(name => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor={`v-due-${draft.key}`}>Due date</label>
                        <input id={`v-due-${draft.key}`} type="date" value={draft.due} onChange={event => change(draft.key, { due: event.target.value })} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              {message && <p className={message.bad ? 'tk-errors' : 'tk-notice'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
              <div className="tk-dialog-actions">
                <button type="button" className="button is-small" onClick={add} disabled={busy !== null || !drafts.some(draft => draft.title.trim())}>{busy === 'adding' ? 'Adding…' : `Add ${plural(drafts.length, 'task')}`}</button>
                <button type="button" className="tk-text-button" onClick={() => setDrafts(null)} disabled={busy !== null}>Back to the note</button>
              </div>
            </>
          ) : (
            <>
              <div className={`tk-recorder${speech.listening ? ' is-on' : ''}`}>
                <button type="button" className="tk-record" ref={element => { if (speech.level) speech.level.current = element; }} onClick={record} disabled={!speech.supported || working} aria-label={speech.listening ? 'Stop recording' : 'Start recording'}>
                  <AdminIcon name={speech.listening ? 'stop' : 'mic'} />
                </button>
                <div className="tk-recorder-text" role="status">
                  <strong>{speech.listening ? 'Listening…' : speech.transcribing ? 'Writing down what you said…' : busy === 'correcting' ? 'Checking the words…' : speech.supported ? (text ? 'Tap to keep talking' : 'Tap and talk') : 'Type your note'}</strong>
                  <span>{speech.listening ? 'Say what needs doing, who for and by when. Tap to stop.' : speech.transcribing ? 'This takes a few seconds.' : busy === 'correcting' ? 'Claude is fixing anything that was misheard.' : !speech.supported ? 'This browser can’t record speech. Chrome, Edge and Safari can.' : voiceReady ? 'English, Urdu or both. Your words appear when you stop.' : 'Your words appear below as you speak.'}</span>
                </div>
                {speech.listening ? <b className="tk-clock">{clock(seconds)}</b> : speech.supported && !voiceReady && (
                  <label className="tk-language">
                    <span className="visually-hidden">Language you’ll speak</span>
                    <select value={language} onChange={event => { setLanguage(event.target.value); localStorage.setItem(LANGUAGE_KEY, event.target.value); }}>
                      {languages.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
              {speech.error && (
                <div className="tk-errors" role="alert">
                  <p>{speech.error}</p>
                  {speech.canRetry && <button type="button" className="tk-link-button" onClick={() => { take.current = { before: text, guesses: [] }; speech.retry(); }}>Try again</button>}
                </div>
              )}

              <div className="field">
                <label htmlFor="voice-text">Your note</label>
                <AutoTextarea id="voice-text" dir="auto" rows={4} value={shown} maxLength={MAX_NOTE_LENGTH} readOnly={speech.listening || working} placeholder="e.g. Ask Hassan to fix the checkout on Chips n Chops by Friday, and send Muntada their new banners." onChange={event => { setText(event.target.value); setAsHeard(null); }} />
              </div>
              {asHeard !== null && (
                <p className="tk-corrected" role="status"><AdminIcon name="sparkles" /> Corrected by Claude. <button type="button" className="tk-link-button" onClick={() => { setText(asHeard); setAsHeard(null); }}>Use the words as heard</button></p>
              )}
              {message && <p className={message.bad ? 'tk-errors' : 'tk-notice'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
              <div className="tk-dialog-actions">
                <button type="button" className="button is-small tk-make" onClick={() => void makeTasks(text, noteId)} disabled={!aiReady || !text.trim() || speech.listening || working}>
                  <AdminIcon name="sparkles" /> {busy === 'thinking' ? 'Reading your note…' : 'Make tasks'}
                </button>
                <button type="button" className="admin-button is-small" onClick={() => void save()} disabled={!text.trim() || speech.listening || working}>{busy === 'saving' ? 'Saving…' : 'Save note'}</button>
                {(text || noteId) && !speech.listening && !working && <button type="button" className="tk-text-button" onClick={() => { startAgain(); setMessage(null); }}>Clear</button>}
              </div>
              {!aiReady && <p className="tk-quiet">Making tasks needs ANTHROPIC_API_KEY on the server. You can still save notes.</p>}

              <section className="tk-detail-section" aria-label="Saved notes">
                <h3>Saved notes {notes && notes.length > 0 && <b>{notes.length}</b>}</h3>
                {notes === null ? <p className="tk-quiet">Loading…</p> : !notes.length ? <p className="tk-quiet">Notes you save or turn into tasks are kept here for the team.</p> : (
                  <ul className="tk-notes">
                    {notes.map(note => (
                      <li key={note.id}>
                        <p dir="auto">{note.body}</p>
                        <div>
                          <small>{note.author} · {timeAgo(note.created_at)}{note.tasks_added > 0 && ` · ${plural(note.tasks_added, 'task')} added`}</small>
                          <button type="button" className="tk-link-button" disabled={working || speech.listening} onClick={() => { setText(note.body); take.current = null; setNoteId(note.id); setAsHeard(null); setMessage(null); document.getElementById('voice-text')?.focus(); }}>Open</button>
                          {confirming === note.id
                            ? <button type="button" className="tk-link-button is-danger" onClick={() => void removeNote(note.id)}>Delete for good?</button>
                            : <button type="button" className="tk-icon-button" aria-label="Delete this note" title="Delete" onClick={() => setConfirming(note.id)}><AdminIcon name="trash" /></button>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
