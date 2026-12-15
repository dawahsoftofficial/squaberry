'use client';

import { useActionState } from 'react';
import { completeSignup, type SignupState } from '../actions';

export default function SignupForm({ token, name, email, reset }: { token: string; name: string; email: string; reset: boolean }) {
  const [state, action, pending] = useActionState<SignupState, FormData>(completeSignup, { error: '' });
  return (
    <form action={action} className="admin-form">
      <input type="hidden" name="token" value={token} />
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" value={email} readOnly autoComplete="username" />
      </div>
      <div className="field">
        <label htmlFor="name">Your name</label>
        <input id="name" name="name" required maxLength={80} defaultValue={name} autoComplete="name" />
      </div>
      <div className="field">
        <label htmlFor="password">{reset ? 'New password' : 'Password'}</label>
        <input id="password" name="password" type="password" required minLength={12} autoComplete="new-password" aria-describedby="password-hint" />
        <p className="field-hint" id="password-hint">At least 12 characters.</p>
      </div>
      <div className="field">
        <label htmlFor="confirm">Type it again</label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? 'signupError' : undefined}
        />
        {state.error && <p className="field-error" id="signupError" role="alert">{state.error}</p>}
      </div>
      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Saving…' : reset ? 'Save new password' : 'Create my login'} <span className="arrow" aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
