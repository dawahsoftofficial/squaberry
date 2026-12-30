'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { createKeyAction, removeProductAction, revokeKeyAction, updateProductAction } from '../../api-key-actions';
import AdminIcon from '../AdminIcon';
import { Modal } from '../tasks/task-ui';
import { apiGuide } from '@/lib/api-guide';
import { OTHER_PRODUCT } from '@/lib/connected-apps';

export type ProductChoice = { slug: string; name: string; builtIn: boolean };

export function CopyText({ text, label, name, onCopied }: { text: string; label: string; name?: string; onCopied?: () => void }) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('');
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState(''), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <button type="button" className={`ds-copy${state === 'copied' ? ' is-copied' : ''}`} aria-label={name && !state ? name : undefined}
      onClick={() => { navigator.clipboard.writeText(text).then(() => { setState('copied'); onCopied?.(); }, () => setState('failed')); }}>
      <AdminIcon name={state === 'copied' ? 'check' : 'copy'} /> <span role="status">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Select it and copy' : label}</span>
    </button>
  );
}

type Made = { key: string; product: { slug: string; name: string } };

/**
 * The button that makes a key, and its pop-up: choose the product (or add another one), name the key, then
 * copy it. If the pop-up is closed before the key is copied, the button brings it back, since the key can't
 * be fetched again.
 */
export function CreateKey({ products, product, label = 'Create key', primary = false }: { products: ProductChoice[]; product?: string; label?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(product ?? '');
  const [name, setName] = useState('');
  const [otherName, setOtherName] = useState('');
  const [otherUrl, setOtherUrl] = useState('');
  const [problem, setProblem] = useState<{ error: string; field?: string }>({ error: '' });
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [copied, setCopied] = useState(false);
  const id = useId();
  const ours = products.filter(item => item.builtIn);
  const added = products.filter(item => !item.builtIn);
  const waiting = made && !copied && !open;

  function begin() {
    if (!waiting) {
      setChosen(product ?? '');
      setName('');
      setOtherName('');
      setOtherUrl('');
      setProblem({ error: '' });
      setMade(null);
      setCopied(false);
    }
    setOpen(true);
  }

  async function create() {
    setBusy(true);
    setProblem({ error: '' });
    try {
      const reply = await createKeyAction({ product: chosen, name, otherName, otherUrl });
      if ('key' in reply) setMade({ key: reply.key, product: reply.product });
      else setProblem(reply);
    } catch {
      setProblem({ error: 'The key couldn’t be made. Check your connection and try again.' });
    }
    setBusy(false);
  }
  const invalid = (field: string) => (problem.field === field ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {});

  return (
    <>
      <button type="button" className={waiting ? 'admin-button is-small ak-waiting' : primary ? 'button is-small ak-primary' : 'admin-button is-small'} onClick={begin}>
        <AdminIcon name={waiting ? 'alert' : 'plus'} /> {waiting ? 'Copy your new key' : label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy={`${id}-title`} className="ak-modal">
        <header className="so-head">
          <div>
            <h2 id={`${id}-title`}>{made ? 'Your new key' : 'Create an API key'}</h2>
            <p className="tk-quiet">{made ? `For ${made.product.name}` : 'It lets a product send its customers and payments here.'}</p>
          </div>
          <button type="button" className="tk-icon-button" onClick={() => setOpen(false)} aria-label="Close"><AdminIcon name="close" /></button>
        </header>

        {made ? (
          <div className="ak-made">
            <div className="ak-secret"><code>{made.key}</code><CopyText text={made.key} label="Copy key" onCopied={() => setCopied(true)} /></div>
            <p className="ak-once"><AdminIcon name="alert" /> <span><b>Copy it now.</b> For safety it’s shown only once. If it gets lost, make a new one and switch this one off.</span></p>
            <ol className="ak-steps">
              <li>Add it to {made.product.name}’s server settings as <code>SQUABERRY_API_KEY</code>. Keep it out of the website’s front end and git.</li>
              <li>Give the guide to whoever works on {made.product.name}, or to Claude in its project.</li>
            </ol>
            <div className="ak-actions">
              <button type="button" className="button is-small" onClick={() => { setCopied(true); setOpen(false); }}>Done</button>
              <CopyText text={apiGuide(made.product)} label="Copy the guide" />
              <Link className="tk-text-button" href="/admin/api-keys/docs">Documentation</Link>
            </div>
          </div>
        ) : (
          <form className="ak-form" onSubmit={event => { event.preventDefault(); void create(); }}>
            <div className="field">
              <label htmlFor={`${id}-product`}>Product</label>
              <select id={`${id}-product`} value={chosen} required disabled={busy} autoFocus={!product} onChange={event => { setChosen(event.target.value); setProblem({ error: '' }); }} {...invalid('product')}>
                <option value="" disabled>Choose a product</option>
                <optgroup label="Our products">{ours.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</optgroup>
                {added.length > 0 && <optgroup label="Other products">{added.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</optgroup>}
                <option value={OTHER_PRODUCT}>Other product…</option>
              </select>
            </div>
            {chosen === OTHER_PRODUCT && (
              <div className="ak-other">
                <div className="field">
                  <label htmlFor={`${id}-other`}>Product name</label>
                  <input id={`${id}-other`} value={otherName} required maxLength={60} disabled={busy} autoFocus placeholder="e.g. Booking system" autoComplete="off" onChange={event => setOtherName(event.target.value)} {...invalid('otherName')} />
                </div>
                <div className="field">
                  <label htmlFor={`${id}-url`}>Website <span className="optional">Optional</span></label>
                  <input id={`${id}-url`} value={otherUrl} maxLength={280} disabled={busy} inputMode="url" placeholder="example.com" autoComplete="off" onChange={event => setOtherUrl(event.target.value)} {...invalid('otherUrl')} />
                </div>
                <p className="field-hint">It gets its own customer list under Clients, and stays in this menu for next time.</p>
              </div>
            )}
            <div className="field">
              <label htmlFor={`${id}-name`}>Where the key is used <span className="optional">Optional</span></label>
              <input id={`${id}-name`} value={name} maxLength={80} disabled={busy} placeholder="Live server" autoComplete="off" autoFocus={Boolean(product)} onChange={event => setName(event.target.value)} />
              <p className="field-hint">A label for you, so you can tell keys apart later.</p>
            </div>
            {problem.error && <p className="field-error" role="alert" id={`${id}-error`}>{problem.error}</p>}
            <div className="ak-actions">
              <button type="submit" className="button is-small" disabled={busy}>{busy ? 'Creating…' : 'Create key'}</button>
              <button type="button" className="tk-text-button" onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </form>
        )}
      </Modal>
    </>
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

/** Rename or remove a product that was added here (ours are fixed). */
export function EditProduct({ slug, name, url, accounts, keys }: { slug: string; name: string; url: string; accounts: number; keys: number }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ name, url });
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  async function run(work: () => Promise<string | void>) {
    setBusy(true);
    setError('');
    try {
      const wrong = await work();
      if (wrong) setError(wrong);
      else setOpen(false);
    } catch {
      setError('That couldn’t be saved. Try again.');
    }
    setBusy(false);
  }
  const lost = [keys ? `${keys} ${keys === 1 ? 'key stops' : 'keys stop'} working` : '', accounts ? `${accounts} ${accounts === 1 ? 'customer' : 'customers'} and their payment history are deleted` : ''].filter(Boolean).join(', and ');
  return (
    <>
      <button type="button" className="tk-icon-button" aria-label={`Edit ${name}`} title="Edit" onClick={() => { setValues({ name, url }); setRemoving(false); setError(''); setOpen(true); }}><AdminIcon name="pencil" /></button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy={`${id}-title`} className="ak-modal">
        <header className="so-head">
          <h2 id={`${id}-title`}>Edit {name}</h2>
          <button type="button" className="tk-icon-button" onClick={() => setOpen(false)} aria-label="Close"><AdminIcon name="close" /></button>
        </header>
        <form className="ak-form" onSubmit={event => { event.preventDefault(); void run(() => updateProductAction(slug, values.name, values.url)); }}>
          <div className="field"><label htmlFor={`${id}-name`}>Product name</label><input id={`${id}-name`} value={values.name} required maxLength={60} disabled={busy} autoComplete="off" onChange={event => setValues({ ...values, name: event.target.value })} /></div>
          <div className="field"><label htmlFor={`${id}-url`}>Website <span className="optional">Optional</span></label><input id={`${id}-url`} value={values.url} maxLength={280} disabled={busy} inputMode="url" autoComplete="off" onChange={event => setValues({ ...values, url: event.target.value })} /></div>
          {error && <p className="field-error" role="alert">{error}</p>}
          {removing ? (
            <div className="ak-remove" role="group" aria-label={`Remove ${name}`}>
              <p>Remove {name}?{lost ? ` Its ${lost}.` : ''} This can’t be undone.</p>
              <button type="button" className="tk-confirm-delete" disabled={busy} onClick={() => void run(() => removeProductAction(slug))}>{busy ? 'Removing…' : 'Remove'}</button>
              <button type="button" className="tk-text-button" autoFocus disabled={busy} onClick={() => setRemoving(false)}>Keep it</button>
            </div>
          ) : (
            <div className="ak-actions">
              <button type="submit" className="button is-small" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
              <button type="button" className="tk-text-button is-danger" disabled={busy} onClick={() => setRemoving(true)}>Remove product</button>
            </div>
          )}
        </form>
      </Modal>
    </>
  );
}
