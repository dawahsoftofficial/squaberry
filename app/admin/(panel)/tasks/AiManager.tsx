'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { addSuggestedTasksAction, correctSpeechAction } from '../../ai-manager-actions';
import AdminIcon from '../AdminIcon';
import { onQuestion, takeQuestion } from './ask-manager';
import { SignedReport, SignOffSteps } from './SignOff';
import { pictureAccept, shrinkPictures, sortPictures, type Picture } from './pictures';
import { AutoTextarea, dueLabel, Modal, uploadTaskFile, useFileDrag } from './task-ui';
import { useDictation } from './useDictation';
import { sendForText, useRecorder } from './useRecorder';
import { MAX_MANAGER_PICTURES, MAX_NOTE_LENGTH } from '@/lib/task-meta';
import type { ManagerReply, ManagerTurn, NextTask, SuggestedTask } from '@/lib/task-ai';
import type { TaskProject } from '@/lib/tasks';

// The AI manager: the round star button at the bottom right of the board. Talk, type, or drop and paste
// pictures. It answers questions about the work, says what to start on, and drafts new tasks, which are
// only added (with their pictures) once someone has checked them.

type Props = {
  projects: TaskProject[];
  project: TaskProject;
  people: string[];
  me: string;
  aiReady: boolean;
  voiceReady: boolean;
  leads: boolean;
  team: boolean;
  onAdded: (message: string) => void;
  onOpenTask: (id: number) => void;
  onAssign: (id: number, name: string) => void;
  onSetDue: (id: number, due: string) => void;
};
type Draft = SuggestedTask & { key: number };
/** `sent` is what Claude is told was said, when that's more than what's on screen. */
type Turn = { who: 'me' | 'manager'; text: string; sent?: string; next?: NextTask[]; signOff?: { reasons: Record<string, string>; report?: string } };

const LANGUAGE_KEY = 'sq-voice-language';
const MAX_TURNS = 12;
const starters = ['What should I work on?', 'Anything left for me today?', 'Can I sign off?', 'What’s overdue or due soon?', 'Which tasks has nobody taken?', 'Review the board', 'Suggest due dates'];
const languages = [
  { code: 'en-PK', label: 'English (Pakistan)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'ur-PK', label: 'Urdu' },
];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const firstName = (name: string) => name.split(/\s+/)[0];

export default function AiManager({ projects, project, people, me, aiReady, voiceReady, leads, team, onAdded, onOpenTask, onAssign, onSetDue }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState<'correcting' | 'thinking' | 'adding' | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [language, setLanguage] = useState('en-GB');
  const [seconds, setSeconds] = useState(0);
  const [asHeard, setAsHeard] = useState<string | null>(null);
  const nextKey = useRef(0);
  const take = useRef<{ before: string; guesses: string[] } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);
  const hear = (phrase: string, guesses: string[] = []) => {
    take.current?.guesses.push(...guesses);
    setText(current => `${current}${current && !/\s$/.test(current) ? ' ' : ''}${phrase}`.slice(0, MAX_NOTE_LENGTH));
  };
  // A proper transcription model when it's set up, otherwise the browser's own recogniser.
  const dictation = useDictation(hear);
  const recorder = useRecorder(sendForText(project.id, (words, checked) => { hear(words); if (checked) take.current = null; }));
  const speech = voiceReady
    ? { ...recorder, interim: '' }
    : { ...dictation, transcribing: false, canRetry: false, retry: () => undefined, level: undefined };
  const working = busy !== null || speech.transcribing;

  const shown = speech.interim ? `${text}${text && !/\s$/.test(text) ? ' ' : ''}${speech.interim}` : text;
  const reviewing = checking && drafts.length > 0;
  // The conversation lasts while the tab is open and carries over from project to project.
  const storageKey = `sq-ai-manager:${me}`;

  useEffect(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (languages.some(item => item.code === saved)) setLanguage(saved!);
    else if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Karachi') setLanguage('en-PK');
  }, []);
  useEffect(() => {
    try { setTurns(JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')); } catch { /* start afresh */ }
  }, [storageKey]);
  useEffect(() => {
    if (loaded.current) sessionStorage.setItem(storageKey, JSON.stringify(turns));
    loaded.current = true;
  }, [turns]); // eslint-disable-line react-hooks/exhaustive-deps
  // (Not when a reason is typed into a report, which also changes the turns.)
  useEffect(() => { const log = logRef.current; if (log) log.scrollTop = log.scrollHeight; }, [turns.length, turns.at(-1)?.text, busy, open, reviewing]);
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
  useEffect(() => { if (reviewing) headingRef.current?.focus(); }, [reviewing]);

  const say = (...added: Turn[]) => setTurns(current => [...current, ...added].slice(-MAX_TURNS));

  // --- Pictures ----------------------------------------------------------------------------------
  function addPictures(files: File[]) {
    const { good, left } = sortPictures(files);
    const room = Math.max(0, MAX_MANAGER_PICTURES - pictures.length);
    const added = good.slice(0, room).map(file => ({ key: nextKey.current++, file, url: URL.createObjectURL(file) }));
    setPictures(current => [...current, ...added]);
    setMessage(left ? { text: 'Only PNG, JPG, GIF and WebP pictures up to 20 MB can go here.', bad: true }
      : good.length > room ? { text: `That’s the most pictures for one message (${MAX_MANAGER_PICTURES}).`, bad: true } : null);
  }
  function removePicture(key: number) {
    const gone = pictures.findIndex(picture => picture.key === key);
    if (gone < 0) return;
    URL.revokeObjectURL(pictures[gone].url);
    setPictures(current => current.filter(picture => picture.key !== key));
    // Drafts point at pictures by their place in the list.
    setDrafts(current => current.map(draft => ({ ...draft, pictures: draft.pictures.filter(place => place !== gone).map(place => (place > gone ? place - 1 : place)) })));
  }
  function clearPictures() {
    pictures.forEach(picture => URL.revokeObjectURL(picture.url));
    setPictures([]);
  }
  const panelDrag = useFileDrag(files => { if (!working && !reviewing) addPictures(files); }, { stop: true });
  const buttonDrag = useFileDrag(files => { setOpen(true); setChecking(false); addPictures(files); }, { stop: true });
  // Ctrl+V works anywhere in the panel. Copied text that comes with a picture of itself (from Word or
  // Excel) pastes as text.
  useEffect(() => {
    if (!open || reviewing || working) return;
    const paste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length || event.clipboardData?.getData('text/plain').trim()) return;
      event.preventDefault();
      addPictures(files);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });

  // --- Talking to the manager --------------------------------------------------------------------
  function close() {
    speech.stop();
    setOpen(false);
  }

  function record() {
    if (speech.listening) { speech.stop(); return; }
    setMessage(null);
    setAsHeard(null);
    take.current = { before: text, guesses: [] };
    void (voiceReady ? recorder.start() : dictation.start(language));
  }

  async function send(said = text.trim()) {
    if ((!said && !pictures.length) || !aiReady || speech.listening || working) return;
    setMessage(null);
    setBusy('thinking');
    try {
      const history: ManagerTurn[] = turns.map(turn => ({ role: turn.who === 'me' ? 'user' : 'assistant', text: turn.sent ?? turn.text }));
      const body = new FormData();
      body.set('project', String(project.id));
      body.set('text', said);
      body.set('history', JSON.stringify(history));
      for (const [index, blob] of (await shrinkPictures(pictures)).entries()) body.append('picture', blob, `picture-${index + 1}.jpg`);
      const response = await fetch('/admin/tasks/ask', { method: 'POST', body });
      const answer = (await response.json().catch(() => ({}))) as Partial<ManagerReply> & { error?: string };
      if (!response.ok || !answer.tasks || !answer.next) throw new Error(answer.error || 'The AI manager couldn’t be reached. Try again.');
      const { reply = '', next, tasks } = answer;
      // Reasons typed into the last report carry over; what was just said wins.
      const typed = turns.findLast(turn => turn.signOff && !turn.signOff.report)?.signOff?.reasons;
      const signOff = answer.signOff ? { reasons: { ...typed, ...answer.signOff.reasons } } : undefined;
      const shownPictures = pictures.length ? `${said ? ' ' : ''}[${plural(pictures.length, 'picture')}]` : '';
      const details = [next.length && `Tasks shown: ${JSON.stringify(next.map(({ id, title }) => ({ id, title })))}`, tasks.length && `Tasks drafted, not added yet: ${JSON.stringify(tasks)}`].filter(Boolean).join('\n');
      say({ who: 'me', text: said + shownPictures }, { who: 'manager', text: reply, sent: details ? `${reply}\n${details}` : reply, next, signOff });
      if (said === text.trim()) { setText(''); setAsHeard(null); }
      if (tasks.length) {
        setDrafts(tasks.map(task => ({ ...task, key: nextKey.current++ })));
        setChecking(true);
      }
    } catch (error) {
      setMessage({ text: error instanceof Error && !(error instanceof TypeError) ? error.message : 'Something went wrong. Check your connection and try again.', bad: true });
    }
    setBusy(null);
  }

  // A question handed over by a reminder, on this page or from another one.
  useEffect(() => {
    const answer = () => {
      const question = takeQuestion();
      if (!question) return;
      setOpen(true);
      setChecking(false);
      void send(question);
    };
    answer();
    return onQuestion(answer);
  });

  function startAgain() {
    setTurns([]);
    setDrafts([]);
    setText('');
    setAsHeard(null);
    setMessage(null);
    clearPictures();
  }

  const updateTurn = (index: number, change: (turn: Turn) => Turn) => setTurns(current => current.map((turn, place) => (place === index ? change(turn) : turn)));
  const updateShown = (id: number, fields: Partial<NextTask>) => setTurns(current => current.map(turn => (turn.next ? { ...turn, next: turn.next.map(item => (item.id === id ? { ...item, ...fields } : item)) } : turn)));
  function assign(task: NextTask) {
    onAssign(task.id, task.suggested);
    updateShown(task.id, { assignee: task.suggested, suggested: '' });
  }
  function setDue(task: NextTask) {
    onSetDue(task.id, task.suggestedDue);
    updateShown(task.id, { due: task.suggestedDue, suggestedDue: '' });
  }

  // --- Checking and adding the drafts --------------------------------------------------------------
  const change = (key: number, fields: Partial<SuggestedTask>) => setDrafts(current => current.map(draft => (draft.key === key ? { ...draft, ...fields } : draft)));
  const ready = drafts.filter(draft => draft.title.trim());

  async function add() {
    if (!ready.length) return;
    setBusy('adding');
    setMessage(null);
    const ids = await addSuggestedTasksAction(ready.map(({ key: _key, ...task }) => task)).catch((): (number | null)[] => []);
    const added = ready.filter((_, index) => ids[index]);
    if (!added.length) { setBusy(null); setMessage({ text: 'The tasks couldn’t be added. Try again.', bad: true }); return; }
    let lost = 0;
    for (const [index, draft] of ready.entries()) {
      const id = ids[index];
      if (!id) continue;
      for (const place of draft.pictures) if (pictures[place]) await uploadTaskFile(id, pictures[place].file, () => undefined).catch(() => { lost += 1; });
    }
    const places = [...new Set(added.map(task => projects.find(item => item.id === task.projectId)?.name).filter(Boolean))];
    const news = `${plural(added.length, 'task')} added to ${places.join(', ')}.`;
    const missing = ready.length - added.length;
    setBusy(null);
    say({ who: 'manager', text: news, sent: `${news} Titles: ${added.map(task => task.title).join('; ')}` });
    setDrafts([]);
    setChecking(false);
    clearPictures();
    setOpen(false);
    onAdded([news, missing && `${plural(missing, 'task')} couldn’t be added.`, lost && `${plural(lost, 'picture')} couldn’t be attached: drop ${lost === 1 ? 'it' : 'them'} on the card instead.`].filter(Boolean).join(' '));
  }

  /** The people to offer for a draft nobody has yet: the manager's pick first. */
  const offered = (draft: Draft) => [...new Set([...(draft.suggested ? [draft.suggested] : []), ...people])].slice(0, 6);

  return (
    <>
      <button type="button" className={`tk-voice-button${buttonDrag.over ? ' is-over' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="AI manager" title="AI manager" {...buttonDrag.props}>
        <AdminIcon name="sparkles" />
      </button>

      <Modal open={open} onClose={close} labelledBy="ai-manager-title" className="tk-modal-voice">
        <div className="tk-voice" {...panelDrag.props}>
          <header className="tk-detail-head">
            <h2 id="ai-manager-title" ref={headingRef} tabIndex={-1}>{reviewing ? 'Check the tasks' : 'AI manager'}</h2>
            <div className="tk-manager-tools">
              {!reviewing && (turns.length > 0 || text || pictures.length > 0) && !speech.listening && !working && <button type="button" className="tk-text-button" onClick={startAgain}>Start again</button>}
              <button type="button" className="tk-icon-button" aria-label="Close" onClick={close}><AdminIcon name="close" /></button>
            </div>
          </header>

          {reviewing ? (
            <>
              <p className="tk-quiet">{turns.at(-1)?.text} Change anything that isn’t right; nothing is added until you say so.</p>
              <ol className="tk-suggestions">
                {drafts.map((draft, index) => (
                  <li key={draft.key}>
                    <div className="tk-suggestion-head">
                      <AutoTextarea className="tk-suggestion-title" rows={1} value={draft.title} maxLength={200} aria-label={`Task ${index + 1}`} onChange={event => change(draft.key, { title: event.target.value.replace(/\n/g, ' ') })} />
                      <button type="button" className="tk-icon-button" aria-label={`Leave out “${draft.title}”`} title="Leave out" onClick={() => setDrafts(current => current.filter(item => item.key !== draft.key))}><AdminIcon name="close" /></button>
                    </div>
                    <AutoTextarea className="tk-suggestion-notes" rows={1} value={draft.notes} maxLength={4000} placeholder="Add a description…" aria-label={`Description of task ${index + 1}`} onChange={event => change(draft.key, { notes: event.target.value })} />
                    {draft.pictures.length > 0 && (
                      <ul className="tk-pictures" aria-label="Pictures for this task">
                        {draft.pictures.flatMap(place => (pictures[place] ? [
                          <li key={pictures[place].key}>
                            <img src={pictures[place].url} alt={pictures[place].file.name} />
                            <button type="button" aria-label={`Leave ${pictures[place].file.name} off this task`} title="Leave off this task" onClick={() => change(draft.key, { pictures: draft.pictures.filter(item => item !== place) })}><AdminIcon name="close" /></button>
                          </li>,
                        ] : []))}
                      </ul>
                    )}
                    {!draft.assignee && (
                      <div className="tk-who" role="group" aria-label={`Who is doing task ${index + 1}?`}>
                        <span>{draft.suggested ? `Should I assign this to ${firstName(draft.suggested)}?` : 'Who’s doing this?'}</span>
                        {offered(draft).map(name => (
                          <button key={name} type="button" className={name === draft.suggested ? 'is-pick' : undefined} title={name} onClick={() => change(draft.key, { assignee: name })}>{name === draft.suggested ? `Yes, ${firstName(name)}` : firstName(name)}</button>
                        ))}
                      </div>
                    )}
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
                <button type="button" className="button is-small" onClick={() => void add()} disabled={busy !== null || !ready.length}>{busy === 'adding' ? 'Adding…' : `Add ${plural(ready.length, 'task')}`}</button>
                <button type="button" className="tk-text-button" onClick={() => setChecking(false)} disabled={busy !== null}>Back to the chat</button>
              </div>
            </>
          ) : (
            <>
              {turns.length > 0 || busy === 'thinking' ? (
                <ol className="tk-chat" ref={logRef} aria-live="polite" tabIndex={0} aria-label="Conversation">
                  {turns.map((turn, index) => (
                    <li key={index} className={turn.who === 'me' ? 'is-me' : undefined}>
                      <p dir="auto"><span className="visually-hidden">{turn.who === 'me' ? 'You: ' : 'AI manager: '}</span>{turn.text}</p>
                      {turn.next && turn.next.length > 0 && (
                        <ul className="tk-next">
                          {turn.next.map(task => {
                            const due = task.due ? dueLabel(task.due) : null;
                            return (
                              <li key={task.id}>
                                <button type="button" className="tk-next-open" onClick={() => {
                                  close();
                                  if (task.projectId === project.id) onOpenTask(task.id);
                                  else router.push(`/admin/tasks?project=${task.projectId}&task=${task.id}`);
                                }}>
                                  <strong>{task.title}</strong>
                                  <span>{[task.project, task.assignee || 'Nobody yet', due && `due ${due.text.toLowerCase()}`.replace('due overdue', 'overdue'), task.why].filter(Boolean).join(' · ')}</span>
                                </button>
                                {task.suggested && <button type="button" className="tk-next-assign" title={`Assign to ${task.suggested}`} onClick={() => assign(task)}>Assign to {firstName(task.suggested)}</button>}
                                {task.suggestedDue && <button type="button" className="tk-next-assign" onClick={() => setDue(task)}>Due {dueLabel(task.suggestedDue).text.replace(/^To/, 'to')}</button>}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {turn.signOff?.report && <SignedReport report={turn.signOff.report} />}
                      {/* Only the latest one can be filled in. */}
                      {turn.signOff && !turn.signOff.report && index === turns.findLastIndex(item => item.signOff) && (
                        <div className="tk-chat-signoff">
                          <SignOffSteps
                            leads={leads}
                            team={team}
                            head={title => <h3>{title}</h3>}
                            given={turn.signOff.reasons}
                            onLoaded={() => window.requestAnimationFrame(() => {
                              const log = logRef.current;
                              const card = log?.querySelector('.tk-chat-signoff:not(.is-signed)');
                              if (log && card) log.scrollTop += card.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
                            })}
                            onReasons={reasons => updateTurn(index, item => ({ ...item, signOff: { reasons } }))}
                            onSigned={report => updateTurn(index, item => ({ ...item, signOff: { reasons: {}, report }, sent: `${item.sent ?? item.text}\nThey have now signed off with this report:\n${report}` }))}
                          />
                        </div>
                      )}
                    </li>
                  ))}
                  {busy === 'thinking' && <li className="is-thinking"><p>Thinking…</p></li>}
                </ol>
              ) : (
                <div className="tk-starters">
                  <p className="tk-quiet">Ask what to work on, or say what needs doing and I’ll write the tasks.</p>
                  {aiReady && <div>{starters.map(starter => <button key={starter} type="button" disabled={working || speech.listening} onClick={() => void send(starter)}>{starter}</button>)}</div>}
                </div>
              )}
              {drafts.length > 0 && <button type="button" className="tk-link-button tk-waiting" onClick={() => setChecking(true)}>{plural(drafts.length, 'task')} waiting to be checked</button>}

              <div className={`tk-recorder${speech.listening ? ' is-on' : ''}`}>
                <button type="button" className="tk-record" ref={element => { if (speech.level) speech.level.current = element; }} onClick={record} disabled={!speech.supported || working} aria-label={speech.listening ? 'Stop recording' : 'Start recording'}>
                  <AdminIcon name={speech.listening ? 'stop' : 'mic'} />
                </button>
                <div className="tk-recorder-text" role="status">
                  <strong>{speech.listening ? 'Listening…' : speech.transcribing ? 'Writing down what you said…' : busy === 'correcting' ? 'Checking the words…' : speech.supported ? (text ? 'Tap to keep talking' : 'Tap and talk') : 'Type your message'}</strong>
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

              <div className="field tk-composer">
                <label htmlFor="ai-manager-text" className="visually-hidden">Your message</label>
                <AutoTextarea
                  id="ai-manager-text"
                  dir="auto"
                  rows={3}
                  value={shown}
                  maxLength={MAX_NOTE_LENGTH}
                  readOnly={speech.listening || working}
                  placeholder="e.g. What are my tasks? Or: fix the checkout on Chips n Chops by Friday. Drop or paste pictures here too."
                  onChange={event => { setText(event.target.value); setAsHeard(null); }}
                  onKeyDown={event => {
                    // Enter sends with a real keyboard; Shift+Enter (or a phone's Enter) starts a new line.
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia('(hover:hover)').matches) return;
                    event.preventDefault();
                    void send();
                  }}
                />
                {pictures.length > 0 && (
                  <ul className="tk-pictures" aria-label="Pictures to send">
                    {pictures.map(picture => (
                      <li key={picture.key}>
                        <img src={picture.url} alt={picture.file.name} />
                        <button type="button" aria-label={`Remove ${picture.file.name}`} title="Remove" disabled={working} onClick={() => removePicture(picture.key)}><AdminIcon name="close" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {asHeard !== null && (
                <p className="tk-corrected" role="status"><AdminIcon name="sparkles" /> Corrected by Claude. <button type="button" className="tk-link-button" onClick={() => { setText(asHeard); setAsHeard(null); }}>Use the words as heard</button></p>
              )}
              {message && <p className={message.bad ? 'tk-errors' : 'tk-notice'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
              <div className="tk-dialog-actions">
                <button type="button" className="button is-small tk-make" onClick={() => void send()} disabled={!aiReady || (!text.trim() && !pictures.length) || speech.listening || working}>
                  <AdminIcon name="sparkles" /> {busy === 'thinking' ? 'Thinking…' : 'Send'}
                </button>
                <button type="button" className="admin-button is-small tk-make" onClick={() => pickRef.current?.click()} disabled={speech.listening || working}><AdminIcon name="picture" /> Add pictures</button>
                <input ref={pickRef} type="file" accept={pictureAccept} multiple hidden onChange={event => { addPictures([...(event.target.files ?? [])]); event.target.value = ''; }} />
              </div>
              {!aiReady && <p className="tk-quiet">The AI manager needs ANTHROPIC_API_KEY on the server.</p>}
            </>
          )}
          {panelDrag.over && !reviewing && <div className="tk-drop-overlay" aria-hidden="true"><AdminIcon name="picture" /> Drop the picture here</div>}
        </div>
      </Modal>
    </>
  );
}
