'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { addSharedCommentAction, addSharedTaskAction, getSharedCommentsAction, saveSharedTaskAction } from '@/app/actions/shared-project';
import AdminIcon from '@/app/admin/(panel)/AdminIcon';
import { AutoTextarea, dueLabel, initials, Linkify, Modal, timeAgo } from '@/app/admin/(panel)/tasks/task-ui';
import Logo from '@/components/Logo';
import type { SharedBoard, SharedCard, SharedColumn, SharedComment } from '@/lib/task-share';

// The client's board. Everyone sees how far along the project is and every task; with an "add and edit"
// link they can also add tasks, change them, move them along and comment. Their name is asked for once
// and kept on their own device.

const NAME_KEY = 'sq-client-name';

function useClientName() {
  const [name, setName] = useState('');
  useEffect(() => { setName(localStorage.getItem(NAME_KEY) ?? ''); }, []);
  return { name, setName: (next: string) => { setName(next); localStorage.setItem(NAME_KEY, next.trim()); } };
}
type ClientName = ReturnType<typeof useClientName>;

function NameField({ id, client }: { id: string; client: ClientName }) {
  return (
    <div className="field">
      <label htmlFor={id}>Your name</label>
      <input id={id} required maxLength={60} autoComplete="name" value={client.name} onChange={event => client.setName(event.target.value)} />
    </div>
  );
}

function Card({ card, done, onOpen }: { card: SharedCard; done: boolean; onOpen: () => void }) {
  const due = card.due ? dueLabel(card.due) : null;
  return (
    <li>
      <button type="button" className="sh-card" onClick={onOpen}>
        <strong>{card.title}</strong>
        {card.notes && <span className="sh-card-notes">{card.notes}</span>}
        <span className="sh-card-foot">
          {due && <span className={`tk-due ${done ? '' : due.tone}`}>{due.text}</span>}
          {card.fromClient && <span className="tk-due">Added by your team</span>}
          {card.comments > 0 && <span className="tk-count-chip"><AdminIcon name="comment" /><span className="visually-hidden">Comments: </span>{card.comments}</span>}
          {card.person && <span className="sh-person"><span className="tk-avatar" aria-hidden="true">{initials(card.person)}</span>{card.person}</span>}
        </span>
      </button>
    </li>
  );
}

function AddTask({ token, client, onAdded, onClose }: { token: string; client: ClientName; onAdded: () => void; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await addSharedTaskAction(token, { title, notes, due, name: client.name }).catch(() => null);
    setSaving(false);
    if (result?.ok) onAdded();
    else setError(result?.error ?? 'That couldn’t be saved. Check your connection and try again.');
  }
  return (
    <form className="tk-add-task" onSubmit={add}>
      <header className="tk-detail-head">
        <h2 id="sh-add-title">Add a task</h2>
        <button type="button" className="tk-icon-button" aria-label="Close" onClick={onClose}><AdminIcon name="close" /></button>
      </header>
      <div className="field">
        <label htmlFor="sh-title">What needs doing?</label>
        <input id="sh-title" required maxLength={200} autoFocus value={title} onChange={event => setTitle(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="sh-notes">Details <span className="optional">(optional)</span></label>
        <AutoTextarea id="sh-notes" rows={3} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)} />
      </div>
      <div className="sh-pair">
        <div className="field">
          <label htmlFor="sh-due">Needed by <span className="optional">(optional)</span></label>
          <input id="sh-due" type="date" value={due} onChange={event => setDue(event.target.value)} />
        </div>
        <NameField id="sh-name" client={client} />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="tk-dialog-actions"><button type="submit" className="button is-small" disabled={saving}>{saving ? 'Adding…' : 'Add task'}</button></div>
    </form>
  );
}

function Detail({ token, card, columns, canEdit, client, onChanged, onClose }: { token: string; card: SharedCard; columns: SharedColumn[]; canEdit: boolean; client: ClientName; onChanged: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(card.title);
  const [notes, setNotes] = useState(card.notes);
  const [due, setDue] = useState(card.due ?? '');
  const [columnId, setColumnId] = useState(card.columnId);
  const [comments, setComments] = useState<SharedComment[] | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    getSharedCommentsAction(token, card.id).then(list => { if (live) setComments(list); }).catch(() => { if (live) setComments([]); });
    return () => { live = false; };
  }, [token, card.id]);

  async function save(fields: { title?: string; notes?: string; due?: string; columnId?: number }) {
    setError(null);
    setSaved(false);
    const result = await saveSharedTaskAction(token, card.id, fields).catch(() => null);
    if (result?.ok) { setSaved(true); onChanged(); }
    else setError(result?.error ?? 'That couldn’t be saved. Check your connection and try again.');
  }

  async function post(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !comment.trim()) return;
    setBusy(true);
    setError(null);
    const result = await addSharedCommentAction(token, card.id, { body: comment, name: client.name }).catch(() => null);
    setBusy(false);
    if (result?.ok) { setComment(''); setComments(result.comments); onChanged(); }
    else setError(result?.error ?? 'That couldn’t be posted. Check your connection and try again.');
  }

  const column = columns.find(item => item.id === columnId);
  return (
    <div className="tk-detail">
      <header className="tk-detail-head">
        <p className="tk-crumb">{column?.name ?? 'Task'}{saved && <span className="sh-saved" role="status">· Saved</span>}</p>
        <button type="button" className="tk-icon-button" aria-label="Close" onClick={onClose}><AdminIcon name="close" /></button>
      </header>
      {canEdit ? (
        <>
          <h2 id="sh-detail-title" className="visually-hidden">{card.title}</h2>
          <div className="field">
            <label htmlFor="sh-edit-title">Task</label>
            <AutoTextarea id="sh-edit-title" className="sh-one-line" rows={1} maxLength={200} value={title} onChange={event => setTitle(event.target.value.replace(/\n/g, ' '))}
              onBlur={() => { if (!title.trim()) setTitle(card.title); else if (title.trim() !== card.title) void save({ title }); }} />
          </div>
          <div className="field">
            <label htmlFor="sh-edit-notes">Details</label>
            <AutoTextarea id="sh-edit-notes" rows={3} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)} onBlur={() => { if (notes.trim() !== card.notes) void save({ notes }); }} />
          </div>
          <div className="sh-pair">
            <div className="field">
              <label htmlFor="sh-edit-column">Status</label>
              <select id="sh-edit-column" value={columnId} onChange={event => { const next = Number(event.target.value); setColumnId(next); void save({ columnId: next }); }}>
                {columns.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sh-edit-due">Needed by</label>
              <input id="sh-edit-due" type="date" value={due} onChange={event => { setDue(event.target.value); void save({ due: event.target.value }); }} />
            </div>
          </div>
        </>
      ) : (
        <>
          <h2 id="sh-detail-title">{card.title}</h2>
          {card.notes && <p className="sh-notes"><Linkify text={card.notes} /></p>}
          {card.due && <p className="tk-quiet">Due {new Date(`${card.due}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
        </>
      )}
      {card.person && <p className="tk-quiet">{card.person} is on this.</p>}

      {(canEdit || (comments && comments.length > 0)) && (
        <section className="tk-detail-section" aria-labelledby="sh-comments">
          <h3 id="sh-comments">Comments</h3>
          {comments === null ? <p className="tk-quiet">Loading…</p> : comments.length > 0 && (
            <ol className="tk-comments">
              {comments.map(item => (
                <li key={item.id}>
                  <span className="tk-avatar" aria-hidden="true">{initials(item.author)}</span>
                  <div>
                    <p className="tk-comment-meta"><b>{item.author}</b> <time dateTime={item.at}>{timeAgo(item.at)}</time></p>
                    <p className="tk-comment-body"><Linkify text={item.body} /></p>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {canEdit && (
            <form className="sh-comment-form" onSubmit={post}>
              <div className="field">
                <label htmlFor="sh-comment">Write a comment</label>
                <AutoTextarea id="sh-comment" rows={2} maxLength={4000} value={comment} onChange={event => setComment(event.target.value)} />
              </div>
              <NameField id="sh-comment-name" client={client} />
              <button type="submit" className="button is-small" disabled={busy || !comment.trim()}>{busy ? 'Posting…' : 'Post comment'}</button>
            </form>
          )}
        </section>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export default function SharedProject({ token, board }: { token: string; board: SharedBoard }) {
  const router = useRouter();
  const client = useClientName();
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());

  // Coming back to the page shows what has changed since.
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') startTransition(() => router.refresh()); };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [router]);

  const doneIds = new Set(board.columns.filter(column => column.done).map(column => column.id));
  const done = board.cards.filter(card => doneIds.has(card.columnId)).length;
  const total = board.cards.length;
  const share = total ? Math.round((done / total) * 100) : 0;
  const open = board.cards.find(card => card.id === openId) ?? null;

  return (
    <main id="main" className="sh-main" style={{ '--project': board.colour } as React.CSSProperties}>
      <header className="sh-head">
        <Logo local className="sh-logo" />
        <div className="sh-title">
          <div>
            <p className="mono">Project progress</p>
            <h1>{board.name}</h1>
          </div>
          {board.canEdit && <button type="button" className="tk-new-task sh-add" onClick={() => setAdding(true)}><AdminIcon name="plus" /> Add a task</button>}
        </div>
        {total > 0 && (
          <div className="sh-progress">
            <p><b>{done} of {total}</b> {total === 1 ? 'task' : 'tasks'} done</p>
            <div className="tk-progress" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}><i style={{ width: `${share}%` }} /></div>
          </div>
        )}
      </header>
      {notice && <p className="tk-notice" role="status">{notice}</p>}

      <div className="sh-board">
        {board.columns.map(column => {
          const cards = board.cards.filter(card => card.columnId === column.id);
          return (
            <section key={column.id} className={`sh-column${column.done ? ' is-done' : ''}`} aria-labelledby={`sh-col-${column.id}`}>
              <h2 id={`sh-col-${column.id}`}><i aria-hidden="true" />{column.name}<span className="tk-count">{cards.length}</span></h2>
              {cards.length ? <ul>{cards.map(card => <Card key={card.id} card={card} done={column.done} onOpen={() => setOpenId(card.id)} />)}</ul> : <p className="tk-quiet">Nothing here right now.</p>}
            </section>
          );
        })}
      </div>
      <p className="sh-foot tk-quiet">{board.canEdit ? 'Anyone with this link can see and change these tasks.' : 'Anyone with this link can see these tasks.'}</p>

      <Modal open={Boolean(open)} onClose={() => setOpenId(null)} labelledBy="sh-detail-title">
        {open && <Detail key={open.id} token={token} card={open} columns={board.columns} canEdit={board.canEdit} client={client} onChanged={refresh} onClose={() => setOpenId(null)} />}
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} labelledBy="sh-add-title">
        <AddTask token={token} client={client} onClose={() => setAdding(false)} onAdded={() => {
          setAdding(false);
          setNotice('Your task has been added.');
          window.setTimeout(() => setNotice(null), 6000);
          refresh();
        }} />
      </Modal>
    </main>
  );
}
