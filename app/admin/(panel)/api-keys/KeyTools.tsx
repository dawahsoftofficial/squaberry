'use client';

import { useActionState, useEffect, useState } from 'react';
import { createKeyAction, revokeKeyAction } from '../../api-key-actions';
import AdminIcon from '../AdminIcon';

export function CopyText({ text, label, name }: { text: string; label: string; name?: string }) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('');
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState(''), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <button type="button" className={`ds-copy${state === 'copied' ? ' is-copied' : ''}`} aria-label={name && !state ? name : undefined}
      onClick={() => { navigator.clipboard.writeText(text).then(() => setState('copied'), () => setState('failed')); }}>
      <AdminIcon name={state === 'copied' ? 'check' : 'copy'} /> <span role="status">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Select it and copy' : label}</span>
    </button>
  );
}

export function CreateKey({ app, appName, first }: { app: string; appName: string; first: boolean }) {
  const [state, submit, pending] = useActionState(createKeyAction, { error: '', key: '', app: '' });
  const [hidden, setHidden] = useState(''); // the key they've said they've saved
  if (state.key && state.key !== hidden) {
    return (
      <div className="ak-new" role="group" aria-label={`New key for ${appName}`}>
        <p><b>Copy this key now.</b> It won’t be shown again. Put it in {appName}’s server settings as <code>SQUABERRY_API_KEY</code>.</p>
        <div className="ak-secret"><code>{state.key}</code><CopyText text={state.key} label="Copy key" /></div>
        <button type="button" className="tk-text-button" onClick={() => setHidden(state.key)}>I’ve saved it</button>
      </div>
    );
  }
  return (
    <form action={submit} className="ak-create">
      <input type="hidden" name="app" value={app} />
      <label className="visually-hidden" htmlFor={`key-name-${app}`}>Name for the new {appName} key</label>
      <input id={`key-name-${app}`} name="name" maxLength={80} placeholder="Name, e.g. Live server" autoComplete="off" />
      <button type="submit" className={first ? 'button is-small' : 'admin-button is-small'} disabled={pending}>{pending ? 'Creating…' : 'Create key'}</button>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
    </form>
  );
}

export function RevokeKey({ id, name, appName }: { id: number; name: string; appName: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="tk-text-button" onClick={() => setAsking(true)} aria-label={`Switch off the key ${name}`}>Switch off</button>;
  return (
    <form action={revokeKeyAction} className="ak-confirm">
      <input type="hidden" name="id" value={id} />
      <span>{appName} can’t send anything with it again.</span>
      <button type="submit" className="tk-confirm-delete">Switch off</button>
      <button type="button" className="tk-text-button" autoFocus onClick={() => setAsking(false)}>Cancel</button>
    </form>
  );
}
