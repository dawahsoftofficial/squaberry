'use client';

import { useEffect, useRef, useState } from 'react';
import { getSpeakLinkAction, replaceSpeakLinkAction } from '../../speak-actions';
import { replaceProjectLinkAction, setProjectShareAction } from '../../tasks-actions';
import AdminIcon, { type AdminIconName } from '../AdminIcon';
import { useMenu } from './task-ui';
import type { ShareMode } from '@/lib/task-meta';
import type { TaskProject } from '@/lib/tasks';

// The two links that work without signing in: a project's client link (Share, on its board), and your own
// "speak a task" link (at the top of the page).

const shareChoices: { mode: ShareMode; icon: AdminIconName; label: string; short: string; detail: string }[] = [
  { mode: 'private', icon: 'lock', label: 'Private', short: 'Private', detail: 'Only our team can open it.' },
  { mode: 'view', icon: 'eye', label: 'Client can view', short: 'Client can view', detail: 'Anyone with the link can see it.' },
  { mode: 'edit', icon: 'pencil', label: 'Client can add and edit', short: 'Client can edit', detail: 'They can also add, change and move tasks, and comment.' },
];

/** A link with Copy, WhatsApp, Open and Replace. */
function LinkRow({ url, message, onReplace }: { url: string; message: string; onReplace: () => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { setCopied(false); setConfirm(false); }, [url]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      field.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }
  return (
    <div className="tk-link">
      <input ref={field} readOnly value={url} aria-label="Link" onFocus={event => event.currentTarget.select()} />
      <div className="tk-link-actions">
        <button type="button" className="button is-small" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</button>
        <a className="tk-link-action" href={`https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a className="tk-link-action" href={url} target="_blank" rel="noopener">Open</a>
      </div>
      {confirm ? (
        <p className="tk-quiet">The old link will stop working. <button type="button" className="tk-link-button" disabled={busy} onClick={() => { setBusy(true); void onReplace().finally(() => { setBusy(false); setConfirm(false); }); }}>Replace it</button></p>
      ) : (
        <button type="button" className="tk-text-button" onClick={() => setConfirm(true)}>Replace this link</button>
      )}
    </div>
  );
}

export function ShareProject({ project, onChanged }: { project: TaskProject; onChanged: () => void }) {
  const menu = useMenu<HTMLDivElement>();
  const [mode, setMode] = useState<ShareMode>(project.share_mode);
  const [token, setToken] = useState(project.share_token);
  const [error, setError] = useState(false);
  useEffect(() => { setMode(project.share_mode); setToken(project.share_token); }, [project.share_mode, project.share_token]);
  const current = shareChoices.find(choice => choice.mode === mode) ?? shareChoices[0];

  async function choose(next: ShareMode) {
    const before = mode;
    setMode(next);
    setError(false);
    try {
      setToken(await setProjectShareAction(project.id, next));
      onChanged();
    } catch {
      setMode(before);
      setError(true);
    }
  }

  return (
    <div className="tk-menu" ref={menu.ref}>
      <button type="button" className={`tk-tool${mode === 'private' ? '' : ' is-on'}`} aria-expanded={menu.open} title={`Share with a client. Now: ${current.label}`} onClick={() => menu.setOpen(!menu.open)}>
        <AdminIcon name={mode === 'private' ? 'share' : current.icon} /> {mode === 'private' ? 'Share' : current.short}
      </button>
      {menu.open && (
        <div className="tk-pop tk-share">
          <fieldset>
            <legend>Who can open {project.name}?</legend>
            {shareChoices.map(choice => (
              <label key={choice.mode}>
                <input type="radio" name="share-mode" checked={mode === choice.mode} onChange={() => void choose(choice.mode)} />
                <AdminIcon name={choice.icon} />
                <span><b>{choice.label}</b><small>{choice.detail}</small></span>
              </label>
            ))}
          </fieldset>
          {error && <p className="field-error" role="alert">That couldn’t be saved. Try again.</p>}
          {mode !== 'private' && token && (
            <>
              <LinkRow url={`${window.location.origin}/project/${token}`} message={`Here’s where you can follow ${project.name}:`} onReplace={async () => { setToken(await replaceProjectLinkAction(project.id)); onChanged(); }} />
              <p className="tk-quiet">They see every task here: its description, dates and who’s on it. They don’t see files, or comments unless you tick “Client can see this”.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function SpeakLink() {
  const menu = useMenu<HTMLDivElement>();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!menu.open || token) return;
    setError(false);
    getSpeakLinkAction().then(setToken).catch(() => setError(true));
  }, [menu.open, token]);
  return (
    <div className="tk-menu tk-speak-link" ref={menu.ref}>
      <button type="button" className="tk-tool" aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}><AdminIcon name="mic" /> Speak a task</button>
      {menu.open && (
        <div className="tk-pop">
          <div className="tk-pop-text">
            <h2>Your speak-a-task link</h2>
            <p className="tk-quiet">Send it to yourself on WhatsApp. Tap it, say the task, and it’s on the board. No sign-in needed, so keep it to yourself.</p>
          </div>
          {error && <p className="field-error" role="alert">Your link couldn’t be loaded. Close this and try again.</p>}
          {token ? <LinkRow url={`${window.location.origin}/speak/${token}`} message="Speak a task:" onReplace={async () => { setToken(await replaceSpeakLinkAction()); }} /> : !error && <p className="tk-quiet">Loading…</p>}
        </div>
      )}
    </div>
  );
}
