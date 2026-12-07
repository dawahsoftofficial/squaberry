'use client';

import { useActionState } from 'react';
import { login, type LoginState } from '../actions';

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: '' });
  return (
    <form action={action} className="admin-form">
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="email">Email <span className="optional">(team logins; leave empty for the site admin)</span></label>
        <input id="email" name="email" type="email" autoComplete="username" />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? 'loginError' : undefined}
        />
        {state.error && <p className="field-error" id="loginError" role="alert">{state.error}</p>}
      </div>
      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'} <span className="arrow" aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
