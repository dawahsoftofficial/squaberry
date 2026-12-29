'use client';

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react';
import { saveEmailAction, saveNameAction, savePasswordAction, type ProfileState } from '../../profile-actions';

function Card({ title, text, action, button, clear = false, children }: { title: string; text: string; action: (state: ProfileState, data: FormData) => Promise<ProfileState>; button: string; clear?: boolean; children: ReactNode }) {
  const [state, submit, pending] = useActionState(action, { error: '', done: '' });
  const form = useRef<HTMLFormElement>(null);
  // Passwords never stay in the boxes once they've been used.
  useEffect(() => { if (state.done && clear) form.current?.reset(); }, [state, clear]);
  return (
    <form
      ref={form}
      className="ds-card pf-form"
      // Submitting this way keeps what was typed when there's an error (a form's action clears it).
      onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); startTransition(() => submit(data)); }}
    >
      <h2>{title}</h2>
      <p className="tk-quiet">{text}</p>
      {children}
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      {state.done && <p className="pf-done" role="status">{state.done}</p>}
      <button type="submit" className="button is-small" disabled={pending}>{pending ? 'Saving…' : button}</button>
    </form>
  );
}

export function NameForm({ name }: { name: string }) {
  return (
    <Card title="Your name" text="Shown on your tasks, comments and reports. Changing it updates the ones you already have." action={saveNameAction} button="Save name">
      <div className="field"><label htmlFor="pf-name">Name</label><input id="pf-name" name="name" defaultValue={name} required maxLength={80} autoComplete="name" /></div>
    </Card>
  );
}

export function EmailForm({ email }: { email: string }) {
  return (
    <Card title="Sign-in email" text="You sign in with this. We’ll let your old address know it changed." action={saveEmailAction} button="Save email">
      <div className="field"><label htmlFor="pf-email">Email</label><input id="pf-email" name="email" type="email" defaultValue={email} required maxLength={160} autoComplete="email" /></div>
      <div className="field"><label htmlFor="pf-email-current">Current password</label><input id="pf-email-current" name="current" type="password" required maxLength={256} autoComplete="current-password" /></div>
    </Card>
  );
}

export function PasswordForm() {
  return (
    <Card title="Password" text="At least 12 characters. Changing it signs you out everywhere else." action={savePasswordAction} button="Change password" clear>
      <div className="field"><label htmlFor="pf-current">Current password</label><input id="pf-current" name="current" type="password" required maxLength={256} autoComplete="current-password" /></div>
      <div className="field"><label htmlFor="pf-new">New password</label><input id="pf-new" name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" /></div>
      <div className="field"><label htmlFor="pf-confirm">New password again</label><input id="pf-confirm" name="confirm" type="password" required minLength={12} maxLength={256} autoComplete="new-password" /></div>
    </Card>
  );
}
