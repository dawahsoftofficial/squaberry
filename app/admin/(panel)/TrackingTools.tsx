'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { addSiteAction } from '../dashboard-actions';
import AdminIcon from './AdminIcon';

export function CopyLink({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button type="button" className={`ds-copy${copied ? ' is-copied' : ''}`} title={url} aria-label={copied ? 'Copied' : `Copy the footer link for ${name}`} onClick={() => { void navigator.clipboard.writeText(url).then(() => setCopied(true)); }}>
      <AdminIcon name={copied ? 'check' : 'copy'} /> <span>{copied ? 'Copied' : 'Copy link'}</span>
    </button>
  );
}

export function AddSite() {
  const [state, submit, pending] = useActionState(addSiteAction, { error: '', done: '' });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.done) form.current?.reset(); }, [state]);
  return (
    <details className="ds-add">
      <summary><AdminIcon name="plus" /> Add another website</summary>
      <form action={submit} ref={form}>
        <div className="field"><label htmlFor="site-name">Client</label><input id="site-name" name="name" required maxLength={120} placeholder="e.g. Tikkay Kebab" /></div>
        <div className="field"><label htmlFor="site-url">Website</label><input id="site-url" name="url" required maxLength={280} placeholder="example.com" inputMode="url" /></div>
        <button type="submit" className="button is-small" disabled={pending}>{pending ? 'Adding…' : 'Add website'}</button>
      </form>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      {state.done && <p className="ds-done" role="status">{state.done}</p>}
    </details>
  );
}
