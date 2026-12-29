'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import AdminIcon from '../AdminIcon';
import { onQuestion, takeQuestion } from './ask-manager';
import { clearChat, loadChat, mediaOf, post, removeTurn, retry, setOpen, updateTurn, useChat, waitingPictures } from './manager-chat';
import ManagerDrafts from './ManagerDrafts';
import { SignedReport, SignOffSteps } from './SignOff';
import { pictureAccept, sortPictures, type Picture } from './pictures';
import { AutoTextarea, dueLabel, useFileDrag } from './task-ui';
import { useDictation } from './useDictation';
import { useRecorder } from './useRecorder';
import { MAX_MANAGER_PICTURES, MAX_NOTE_LENGTH } from '@/lib/task-meta';
import type { NextTask } from '@/lib/task-ai';
import type { TaskProject } from '@/lib/tasks';

// The AI manager: a chat docked at the bottom right of the board, opened with the star button. Type, send
// a voice note, or drop and paste pictures; the board stays usable beside it. It answers questions about
// the work, says what to start on, and drafts new tasks under its reply (ManagerDrafts), which are only
// added when someone presses the button or tells it to. The conversation itself is in manager-chat.ts.

type Props = {
  projects: TaskProject[];
  project: TaskProject;
  people: string[];
  me: string;
  aiReady: boolean;
  voiceReady: boolean;
  leads: boolean;
  team: boolean;
  onOpenTask: (id: number) => void;
  onAssign: (id: number, name: string) => void;
  onSetDue: (id: number, due: string) => void;
};

const LANGUAGE_KEY = 'sq-voice-language';
const starters = ['What should I work on?', 'Anything left for me today?', 'Can I sign off?', 'What’s overdue or due soon?', 'Which tasks has nobody taken?', 'Review the board', 'Suggest due dates'];
const languages = [
  { code: 'en-PK', label: 'English (Pakistan)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'ur-PK', label: 'Urdu' },
];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const time = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const firstName = (name: string) => name.split(/\s+/)[0];

/** A voice note in the chat. It can be played until the page is reloaded; after that only its words are left. */
function VoiceNote({ url, seconds }: { url?: string; seconds: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  return (
    <div className="tk-note">
      {url ? (
        <button type="button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} onClick={() => { if (playing) audio.current?.pause(); else void audio.current?.play().catch(() => undefined); }}><AdminIcon name={playing ? 'pause' : 'play'} /></button>
      ) : <span><AdminIcon name="mic" /></span>}
      <i aria-hidden="true"><b style={{ width: `${Math.min(100, (at / Math.max(seconds, 1)) * 100)}%` }} /></i>
      <small><span className="visually-hidden">Voice note, </span>{clock(playing || at ? at : seconds)}</small>
      {url && <audio ref={audio} src={url} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={event => setAt(event.currentTarget.currentTime)} onEnded={() => { setPlaying(false); setAt(0); }} />}
    </div>
  );
}

export default function AiManager({ projects, project, people, me, aiReady, voiceReady, leads, team, onOpenTask, onAssign, onSetDue }: Props) {
  const router = useRouter();
  const { open, turns, added } = useChat();
  const [text, setText] = useState('');
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [language, setLanguage] = useState('en-GB');
  const [seconds, setSeconds] = useState(0);
  const began = useRef(0);
  const nextKey = useRef(0);
  const heard = useRef<{ words: string[]; guesses: string[] } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const length = () => Math.max(1, Math.round((Date.now() - began.current) / 1000));

  // --- Voice notes: recorded and sent like any message. Without the transcription service, the browser's
  // own recogniser writes the words as they're spoken instead.
  const recorder = useRecorder(async audio => { post(project.id, { audio, voice: length(), pictures: takePictures() }); return null; });
  const dictation = useDictation((phrase, guesses = []) => { heard.current?.words.push(phrase); heard.current?.guesses.push(...guesses); });
  const speech = voiceReady ? recorder : dictation;
  const listening = speech.listening;

  useEffect(() => { loadChat(me); }, [me]);
  useEffect(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (languages.some(item => item.code === saved)) setLanguage(saved!);
    else if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Karachi') setLanguage('en-PK');
  }, []);
  useEffect(() => { if (added) router.refresh(); }, [added, router]);
  useEffect(() => {
    if (!listening) return;
    began.current = Date.now();
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - began.current) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [listening]);
  // The browser's recogniser hands over its last words just before it stops.
  useEffect(() => {
    const said = heard.current;
    if (listening || !said) return;
    heard.current = null;
    if (said.words.length) post(project.id, { text: said.words.join(' ').slice(0, MAX_NOTE_LENGTH), guesses: said.guesses, voice: length(), pictures: takePictures() });
  }, [listening]); // eslint-disable-line react-hooks/exhaustive-deps

  // The newest message stays in view, and a long answer is read from its top.
  const last = turns.at(-1);
  useEffect(() => {
    const log = logRef.current;
    const newest = log?.lastElementChild;
    if (!open || !log || !(newest instanceof HTMLElement)) return;
    log.scrollTop = newest.classList.contains('is-me') ? log.scrollHeight : Math.min(log.scrollHeight, newest.offsetTop - 12);
  }, [open, turns.length, last?.state, last?.text]);
  const typeHere = () => { if (window.matchMedia('(hover:hover)').matches) boxRef.current?.querySelector('textarea')?.focus(); else panelRef.current?.focus(); };
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) typeHere();
    else if (wasOpen.current) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  function close() {
    if (listening) return; // send or delete the voice note first
    setOpen(false);
  }

  // --- Pictures ----------------------------------------------------------------------------------
  function addPictures(files: File[]) {
    const { good, left } = sortPictures(files);
    const room = Math.max(0, MAX_MANAGER_PICTURES - pictures.length - waitingPictures().length);
    setPictures(current => [...current, ...good.slice(0, room).map(file => ({ key: nextKey.current++, file, url: URL.createObjectURL(file) }))]);
    setProblem(left ? 'Only PNG, JPG, GIF and WebP pictures up to 20 MB can go here.' : good.length > room ? `That’s the most pictures at once (${MAX_MANAGER_PICTURES}).` : null);
  }
  function removePicture(picture: Picture) {
    URL.revokeObjectURL(picture.url);
    setPictures(current => current.filter(item => item !== picture));
  }
  function takePictures() {
    setPictures([]);
    return pictures;
  }
  const panelDrag = useFileDrag(addPictures, { stop: true });
  const buttonDrag = useFileDrag(files => { setOpen(true); addPictures(files); }, { stop: true });

  // --- Sending -----------------------------------------------------------------------------------
  function send(said = text.trim()) {
    if (!aiReady || listening || (!said && !pictures.length)) return;
    setProblem(null);
    if (said === text.trim()) setText('');
    post(project.id, { text: said, pictures: takePictures() });
  }
  function record() {
    setProblem(null);
    if (voiceReady) { void recorder.start(); return; }
    heard.current = { words: [], guesses: [] };
    dictation.start(language);
  }
  function discard() {
    if (voiceReady) recorder.cancel();
    else { heard.current = null; dictation.stop(); }
    typeHere();
  }

  // A question handed over by a reminder, on this page or from another one.
  useEffect(() => {
    const answer = () => {
      const question = takeQuestion();
      if (!question) return;
      loadChat(me);
      setOpen(true);
      if (aiReady) post(project.id, { text: question });
    };
    answer();
    return onQuestion(answer);
  }, [me, project.id, aiReady]);

  const updateShown = (id: number, fields: Partial<NextTask>) => turns.forEach(turn => { if (turn.next?.some(item => item.id === id)) updateTurn(turn.id, { next: turn.next.map(item => (item.id === id ? { ...item, ...fields } : item)) }); });
  function openTask(task: NextTask) {
    if (window.matchMedia('(max-width:600px)').matches) setOpen(false); // the chat fills a phone's screen
    if (task.projectId === project.id) onOpenTask(task.id);
    else router.push(`/admin/tasks?project=${task.projectId}&task=${task.id}`);
  }
  const lastSignOff = turns.findLast(item => item.signOff)?.id;
  const error = problem ?? speech.error;

  return (
    <>
      {!open && (
        <button ref={buttonRef} type="button" className={`tk-voice-button${buttonDrag.over ? ' is-over' : ''}`} onClick={() => setOpen(true)} aria-label="Chat with the AI manager" title="Chat with the AI manager" {...buttonDrag.props}>
          <AdminIcon name="sparkles" />
        </button>
      )}

      {open && (
        <section
          ref={panelRef}
          className="tk-chatbox"
          role="dialog"
          aria-labelledby="ai-manager-title"
          tabIndex={-1}
          {...panelDrag.props}
          onKeyDown={event => { if (event.key === 'Escape') close(); }}
          onPaste={event => {
            // Copied text that comes with a picture of itself (from Word or Excel) pastes as text.
            const files = [...event.clipboardData.files];
            if (!files.length || event.clipboardData.getData('text/plain').trim()) return;
            event.preventDefault();
            addPictures(files);
          }}
        >
          <header>
            <span aria-hidden="true"><AdminIcon name="sparkles" /></span>
            <h2 id="ai-manager-title">AI manager</h2>
            {turns.length > 0 && <button type="button" className="tk-text-button" onClick={() => { clearChat(); typeHere(); }}>New chat</button>}
            <button type="button" className="tk-icon-button" aria-label="Close chat" disabled={listening} onClick={close}><AdminIcon name="down" /></button>
          </header>

          <ol className="tk-chat" ref={logRef} aria-live="polite" tabIndex={0} aria-label="Conversation">
            {!turns.length && (
              <li>
                <p>Hi {firstName(me)}. Ask me what to work on, or tell me what needs doing and I’ll write the tasks. You can type or send a voice note, in English or Urdu.</p>
                {aiReady && <div className="tk-starters">{starters.map(starter => <button key={starter} type="button" disabled={listening} onClick={() => send(starter)}>{starter}</button>)}</div>}
              </li>
            )}
            {turns.map(turn => {
              const kept = mediaOf(turn.id);
              return (
                <li key={turn.id} className={turn.who === 'me' ? 'is-me' : undefined}>
                  <div className="tk-bubble">
                    <span className="visually-hidden">{turn.who === 'me' ? 'You: ' : 'AI manager: '}</span>
                    {turn.voice !== undefined && <VoiceNote url={kept?.url} seconds={turn.voice} />}
                    {turn.who === 'me' && turn.pictures && (kept?.pictures.length
                      ? <div className="tk-sent-pictures">{kept.pictures.map(picture => <img key={picture.key} src={picture.url} alt={picture.file.name} />)}</div>
                      : <small>{turn.pictures === 1 ? '1 picture' : `${turn.pictures} pictures`}</small>)}
                    {turn.text && <p dir="auto">{turn.text}</p>}
                    <time dateTime={new Date(turn.at).toISOString()}>{time(turn.at)}</time>
                  </div>
                  {turn.state === 'failed' && (
                    <div className="tk-failed" role="alert">
                      <span>{turn.error}</span>
                      <button type="button" className="tk-link-button" onClick={() => retry(turn.id, project.id)}>Try again</button>
                      <button type="button" className="tk-link-button" onClick={() => removeTurn(turn.id)}>Delete</button>
                    </div>
                  )}
                  {turn.next && (
                    <ul className="tk-next">
                      {turn.next.map(task => {
                        const due = task.due ? dueLabel(task.due) : null;
                        return (
                          <li key={task.id}>
                            <button type="button" className="tk-next-open" onClick={() => openTask(task)}>
                              <strong>{task.title}</strong>
                              <span>{[task.project, task.assignee || 'Nobody yet', due && `due ${due.text.toLowerCase()}`.replace('due overdue', 'overdue'), task.why].filter(Boolean).join(' · ')}</span>
                            </button>
                            {task.suggested && <button type="button" className="tk-next-assign" title={`Assign to ${task.suggested}`} onClick={() => { onAssign(task.id, task.suggested); updateShown(task.id, { assignee: task.suggested, suggested: '' }); }}>Assign to {firstName(task.suggested)}</button>}
                            {task.suggestedDue && <button type="button" className="tk-next-assign" onClick={() => { onSetDue(task.id, task.suggestedDue); updateShown(task.id, { due: task.suggestedDue, suggestedDue: '' }); }}>Due {dueLabel(task.suggestedDue).text.replace(/^To/, 'to')}</button>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {turn.drafts && <ManagerDrafts turn={turn} projects={projects} people={people} />}
                  {turn.signOff?.report && <SignedReport report={turn.signOff.report} />}
                  {/* Only the latest one can be filled in. */}
                  {turn.signOff && !turn.signOff.report && turn.id === lastSignOff && (
                    <div className="tk-chat-signoff">
                      <SignOffSteps
                        leads={leads}
                        team={team}
                        head={title => <h3>{title}</h3>}
                        given={turn.signOff.reasons}
                        onReasons={reasons => updateTurn(turn.id, { signOff: { reasons } })}
                        onSigned={report => updateTurn(turn.id, { signOff: { reasons: {}, report } })}
                      />
                    </div>
                  )}
                  {(turn.state === 'hearing' || turn.state === 'thinking') && (
                    <div className="tk-bubble tk-typing" role="status">
                      <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
                      <span className={turn.state === 'hearing' ? undefined : 'visually-hidden'}>{turn.state === 'hearing' ? 'Listening to your voice note' : 'The AI manager is typing'}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <footer>
            {error && <p className="tk-errors" role="alert">{error}</p>}
            {!aiReady && <p className="tk-quiet">The AI manager needs ANTHROPIC_API_KEY on the server.</p>}
            {pictures.length > 0 && (
              <ul className="tk-pictures" aria-label="Pictures to send">
                {pictures.map(picture => (
                  <li key={picture.key}>
                    <img src={picture.url} alt={picture.file.name} />
                    <button type="button" aria-label={`Remove ${picture.file.name}`} title="Remove" onClick={() => removePicture(picture)}><AdminIcon name="close" /></button>
                  </li>
                ))}
              </ul>
            )}
            {listening ? (
              <div className="tk-compose is-recording" ref={element => { recorder.level.current = element; }}>
                <button type="button" className="tk-icon-button" aria-label="Delete voice note" title="Delete" onClick={discard}><AdminIcon name="trash" /></button>
                <div role="status"><i aria-hidden="true" /><b>{clock(seconds)}</b><span>{(!voiceReady && dictation.interim) || 'Recording…'}</span></div>
                <button type="button" className="tk-send" aria-label="Send voice note" title="Send" autoFocus onClick={() => { speech.stop(); typeHere(); }}><AdminIcon name="send" /></button>
              </div>
            ) : (
              <div className="tk-compose" ref={boxRef}>
                <button type="button" className="tk-icon-button" aria-label="Add pictures" title="Add pictures" onClick={() => pickRef.current?.click()}><AdminIcon name="picture" /></button>
                <label htmlFor="ai-manager-text" className="visually-hidden">Your message</label>
                <AutoTextarea
                  id="ai-manager-text"
                  dir="auto"
                  rows={1}
                  value={text}
                  maxLength={MAX_NOTE_LENGTH}
                  placeholder="Message"
                  onChange={event => setText(event.target.value)}
                  onKeyDown={event => {
                    // Enter sends with a real keyboard; Shift+Enter (or a phone's Enter) starts a new line.
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia('(hover:hover)').matches) return;
                    event.preventDefault();
                    send();
                  }}
                />
                {text.trim() || pictures.length || !speech.supported
                  ? <button type="button" className="tk-send" aria-label="Send" title="Send" disabled={!aiReady || (!text.trim() && !pictures.length)} onClick={() => { send(); typeHere(); }}><AdminIcon name="send" /></button>
                  : <button type="button" className="tk-send" aria-label="Record a voice note" title="Record a voice note" disabled={!aiReady} onClick={record}><AdminIcon name="mic" /></button>}
                <input ref={pickRef} type="file" accept={pictureAccept} multiple hidden onChange={event => { addPictures([...(event.target.files ?? [])]); event.target.value = ''; }} />
              </div>
            )}
            {!voiceReady && speech.supported && !listening && (
              <label className="tk-language">
                <span>Voice notes in</span>
                <select value={language} onChange={event => { setLanguage(event.target.value); localStorage.setItem(LANGUAGE_KEY, event.target.value); }}>
                  {languages.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </label>
            )}
          </footer>
          {panelDrag.over && <div className="tk-drop-overlay" aria-hidden="true"><AdminIcon name="picture" /> Drop the picture here</div>}
        </section>
      )}
    </>
  );
}
