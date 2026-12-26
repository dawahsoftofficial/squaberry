'use client';

import { useEffect, useRef, useState } from 'react';
import type { AddedTask, SpeakReply } from './add/route';
import AdminIcon from '@/app/admin/(panel)/AdminIcon';
import { AutoTextarea, dueLabel } from '@/app/admin/(panel)/tasks/task-ui';
import { useRecorder } from '@/app/admin/(panel)/tasks/useRecorder';
import Logo from '@/components/Logo';

// One big microphone button. What's said is written up and added at once; each task then shows where it
// went, with its project and person to change, and Undo.

type Props = { token: string; owner: string; projects: { id: number; name: string; inbox: boolean }[]; people: string[]; voiceReady: boolean };
type Item = AddedTask & { state?: 'saving' | 'removed'; error?: string };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');

export default function SpeakTask({ token, owner, projects, people, voiceReady }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [heard, setHeard] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(!voiceReady);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  // The same note keeps its id when it's sent again, so it's never added twice.
  const noteId = useRef('');
  const typedNote = useRef({ text: '', id: '' });

  async function send(body: FormData): Promise<string | null> {
    const response = await fetch(`/speak/${token}/add`, { method: 'POST', body });
    const reply = (await response.json().catch(() => ({}))) as Partial<SpeakReply> & { error?: string };
    if (!response.ok || !reply.tasks) throw new Error(reply.error || (response.status === 413 ? 'That recording is too long for the server.' : 'That couldn’t be sent.'));
    if (!reply.tasks.length) return reply.heard ? `No task in that. I heard: “${reply.heard}”` : 'No words were heard. Hold the phone closer and try again.';
    setItems(current => [...reply.tasks!, ...current]);
    setHeard(reply.heard ?? '');
    setNote(reply.note ?? null);
    return null;
  }

  const recorder = useRecorder(audio => {
    const body = new FormData();
    body.set('id', noteId.current);
    body.set('audio', audio, 'note');
    return send(body);
  });
  const working = recorder.transcribing || sending;

  useEffect(() => {
    if (!recorder.listening) return;
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds(current => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recorder.listening]);

  function record() {
    if (recorder.listening) { recorder.stop(); return; }
    setProblem(null);
    noteId.current = newId();
    void recorder.start();
  }

  async function addTyped(event: React.FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    if (!text || working) return;
    if (typedNote.current.text !== text) typedNote.current = { text, id: newId() };
    setSending(true);
    setProblem(null);
    const body = new FormData();
    body.set('id', typedNote.current.id);
    body.set('text', text);
    try {
      const trouble = await send(body);
      setProblem(trouble);
      if (!trouble) { setTyped(''); typedNote.current = { text: '', id: '' }; }
    } catch (error) {
      setProblem(error instanceof Error && !(error instanceof TypeError) ? error.message : 'That couldn’t be sent. Check your connection and try again.');
    }
    setSending(false);
  }

  async function change(item: Item, fields: { projectId?: number; assignee?: string; title?: string; remove?: true }) {
    const put = (next: Partial<Item>) => setItems(current => current.map(other => (other.id === item.id ? { ...other, ...next } : other)));
    const { remove, ...shown } = fields;
    put({ ...shown, state: 'saving', error: undefined });
    let trouble: string | null = null;
    try {
      const response = await fetch(`/speak/${token}/change`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, key: item.key, ...fields }) });
      if (!response.ok) trouble = ((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'That change couldn’t be saved.';
    } catch {
      trouble = 'That change couldn’t be saved. Check your connection.';
    }
    if (trouble) put({ projectId: item.projectId, assignee: item.assignee, title: item.title, state: undefined, error: trouble });
    else put({ state: remove ? 'removed' : undefined });
  }

  const error = problem ?? recorder.error;
  const status = recorder.listening ? 'Listening. Tap when you’re done.' : working ? 'Writing it up…' : items.length ? 'Tap to add another' : 'Tap and say the task';
  return (
    <main id="main" className="sh-speak">
      <Logo local className="sh-logo" />
      <h1>Speak a task</h1>
      <p className="sh-speak-hint">Say what needs doing. Add the project, who it’s for and a date if you like.</p>

      {voiceReady && (
        <div className={`sh-mic${recorder.listening ? ' is-on' : ''}`}>
          <button
            ref={element => { recorder.level.current = element; }}
            type="button"
            className="tk-record"
            aria-label={recorder.listening ? 'Stop and add the task' : 'Start recording'}
            disabled={working || !recorder.supported}
            onClick={record}
          >
            <AdminIcon name={recorder.listening ? 'stop' : 'mic'} />
          </button>
          <p role="status">{recorder.supported ? status : 'This browser can’t record. Type the task instead.'}</p>
          {recorder.listening && <span className="tk-clock">{clock(seconds)}</span>}
        </div>
      )}
      {error && <p className="sh-error" role="alert">{error}</p>}
      {recorder.canRetry && !working && <button type="button" className="admin-button" onClick={recorder.retry}>Send it again</button>}

      {items.length > 0 && (
        <section className="sh-added" aria-labelledby="sh-added">
          <h2 id="sh-added">Added</h2>
          {note && <p className="tk-quiet">{note}</p>}
          <ul>
            {items.map(item => item.state === 'removed' ? (
              <li key={item.id} className="is-removed"><p>“{item.title}” removed.</p></li>
            ) : (
              <li key={item.id} aria-busy={item.state === 'saving'}>
                <AutoTextarea className="tk-suggestion-title" rows={1} maxLength={200} defaultValue={item.title} aria-label="Task" key={item.title}
                  onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                  onBlur={event => {
                    const title = event.currentTarget.value.replace(/\s+/g, ' ').trim();
                    if (!title) event.currentTarget.value = item.title;
                    else if (title !== item.title) void change(item, { title });
                  }} />
                {item.notes && <p className="sh-notes">{item.notes}</p>}
                <div className="sh-pair">
                  <div className="field">
                    <label htmlFor={`project-${item.id}`}>Project</label>
                    <select id={`project-${item.id}`} value={item.projectId} disabled={item.state === 'saving'} onChange={event => void change(item, { projectId: Number(event.target.value) })}>
                      {[...projects].sort((a, b) => Number(b.inbox) - Number(a.inbox)).map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`person-${item.id}`}>Assigned to</label>
                    <select id={`person-${item.id}`} value={item.assignee} disabled={item.state === 'saving'} onChange={event => void change(item, { assignee: event.target.value })}>
                      <option value="">Nobody yet</option>
                      {people.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="sh-item-foot">
                  {item.due && <span className={`tk-due ${dueLabel(item.due).tone}`}>Due {dueLabel(item.due).text}</span>}
                  <button type="button" className="tk-text-button" disabled={item.state === 'saving'} onClick={() => void change(item, { remove: true })}>Undo</button>
                </div>
                {item.error && <p className="field-error" role="alert">{item.error}</p>}
              </li>
            ))}
          </ul>
          {heard && !/[\u0900-\u097F\u0600-\u06FF]/.test(heard) && <p className="tk-quiet">Heard: “{heard}”</p>}
        </section>
      )}

      {typing ? (
        <form className="sh-type" onSubmit={addTyped}>
          <div className="field">
            <label htmlFor="sh-typed">Type the task</label>
            <AutoTextarea id="sh-typed" rows={3} maxLength={8000} value={typed} onChange={event => setTyped(event.target.value)} />
          </div>
          <button type="submit" className="button" disabled={!typed.trim() || working}>{sending ? 'Adding…' : 'Add task'}</button>
        </form>
      ) : (
        <button type="button" className="tk-text-button" onClick={() => setTyping(true)}>Type it instead</button>
      )}
      <p className="sh-foot tk-quiet">Tasks are added as {owner}. This link is yours, so keep it to yourself.</p>
    </main>
  );
}
