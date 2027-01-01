'use client';

import { useEffect, useState } from 'react';
import { getImportLinkAction, setImportLinkAction } from '../../tasks-actions';
import { CopyText } from '../api-keys/KeyTools';
import AdminIcon from '../AdminIcon';
import { timeAgo, useMenu } from './task-ui';
import type { ImportLink as Link } from '@/lib/task-import';
import { importPrompt } from '@/lib/task-import-guide';

// A project's import link (lib/task-import.ts): paste it into an AI thread, and it puts the work it has done
// on this board with the hours. Shown on the board ("Import") and, for every project, on the API pages.

const addressOf = (token: string) => `${window.location.origin}/api/v1/task-import/${token}`;

export function ImportLinkTools({ projectId, name, link, onChange }: { projectId: number; name: string; link: Link | null; onChange: (link: Link | null) => void }) {
  const [asking, setAsking] = useState<'replace' | 'off' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [shown, setShown] = useState(false); // the address needs the browser's own origin
  useEffect(() => setShown(true), []);

  async function set(on: boolean) {
    setBusy(true);
    setError(false);
    try {
      onChange(await setImportLinkAction(projectId, on));
      setAsking(null);
    } catch {
      setError(true);
    }
    setBusy(false);
  }

  const problem = error && <p className="field-error" role="alert">That couldn’t be saved. Try again.</p>;
  if (!link) return <>{problem}<button type="button" className="button is-small" disabled={busy} onClick={() => void set(true)}>{busy ? 'Making it…' : 'Make the link'}</button></>;
  const url = shown ? addressOf(link.token) : '';
  return (
    <div className="tk-link">
      <input readOnly value={url} aria-label={`Import link for ${name}`} onFocus={event => event.currentTarget.select()} />
      <div className="tk-link-actions">
        <CopyText text={importPrompt(name, url)} label="Copy for an AI" name={`Copy for an AI: ${name}`} />
        <CopyText text={url} label="Link only" name={`Copy only the link: ${name}`} />
      </div>
      {problem}
      {asking ? (
        <p className="tk-quiet" role="status">{asking === 'off' ? 'Nobody can add tasks with it after this.' : 'The old link will stop working.'} <button type="button" className="tk-link-button" disabled={busy} onClick={() => void set(asking === 'replace')}>{asking === 'off' ? 'Switch it off' : 'Replace it'}</button> or <button type="button" className="tk-link-button" disabled={busy} onClick={() => setAsking(null)}>keep it</button></p>
      ) : (
        <p className="tk-quiet im-foot">
          <span>{link.usedAt ? `Last used ${timeAgo(link.usedAt)}` : 'Not used yet'}</span>
          <button type="button" className="tk-text-button" onClick={() => setAsking('replace')}>Replace</button>
          <button type="button" className="tk-text-button" onClick={() => setAsking('off')}>Switch off</button>
        </p>
      )}
    </div>
  );
}

/** The button on a project's board. */
export default function ImportLink({ projectId, name }: { projectId: number; name: string }) {
  const menu = useMenu<HTMLDivElement>();
  const [link, setLink] = useState<Link | null | undefined>(undefined);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!menu.open) return;
    setError(false);
    getImportLinkAction(projectId).then(setLink).catch(() => setError(true));
  }, [menu.open, projectId]);
  return (
    <div className="tk-menu" ref={menu.ref}>
      <button type="button" className="tk-tool" aria-expanded={menu.open} title="Have an AI add finished tasks and their hours" onClick={() => menu.setOpen(!menu.open)}><AdminIcon name="sparkles" /> Import</button>
      {menu.open && (
        <div className="tk-pop">
          <div className="tk-pop-text">
            <h2>Import tasks from an AI</h2>
            <p className="tk-quiet">Paste this into the AI thread that did the work. It adds the finished tasks here, with their hours, ready for a report.</p>
          </div>
          {error ? <p className="field-error" role="alert">The link couldn’t be loaded. Close this and try again.</p> : link === undefined ? <p className="tk-quiet">Loading…</p> : <ImportLinkTools projectId={projectId} name={name} link={link} onChange={setLink} />}
        </div>
      )}
    </div>
  );
}

/** Every project's link, on the API pages. */
export function ImportLinkList({ projects }: { projects: { id: number; name: string; link: Link | null; imported: number }[] }) {
  const [links, setLinks] = useState(() => new Map(projects.map(project => [project.id, project.link])));
  return (
    <ul className="ds-card im-list">
      {projects.map(project => (
        <li key={project.id}>
          <div>
            <h2>{project.name}</h2>
            <p className="tk-quiet">{project.imported ? `${project.imported} ${project.imported === 1 ? 'task' : 'tasks'} imported` : 'Nothing imported yet'}</p>
          </div>
          <ImportLinkTools projectId={project.id} name={project.name} link={links.get(project.id) ?? null} onChange={link => setLinks(current => new Map(current).set(project.id, link))} />
        </li>
      ))}
    </ul>
  );
}
