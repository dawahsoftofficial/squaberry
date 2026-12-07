'use client';

import { useActionState } from 'react';
import { addTeamUser, resetTeamUserPassword, type TeamUserState } from '../../actions';

function NewPassword({ state }: { state: TeamUserState }) {
  if (!state.created) return null;
  return (
    <div className="users-password" role="status">
      <p>
        Password for <strong>{state.created.name}</strong> ({state.created.email}). Copy it now: it won’t be shown again.
      </p>
      <code>{state.created.password}</code>
    </div>
  );
}

export function AddTeamUserForm() {
  const [state, action, pending] = useActionState<TeamUserState, FormData>(addTeamUser, { error: '' });
  return (
    <>
      <form action={action} className="admin-form users-form">
        <div className="field">
          <label htmlFor="user-name">Name</label>
          <input id="user-name" name="name" required maxLength={80} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="user-email">Email</label>
          <input id="user-email" name="email" type="email" required maxLength={160} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="user-role">Can open</label>
          <select id="user-role" name="role" defaultValue="presentations">
            <option value="presentations">Presentations only</option>
          </select>
        </div>
        {state.error && <p className="field-error" role="alert">{state.error}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Adding…' : 'Add login'} <span className="arrow" aria-hidden="true">+</span>
        </button>
      </form>
      <NewPassword state={state} />
    </>
  );
}

export function ResetPasswordButton({ id }: { id: number }) {
  const [state, action, pending] = useActionState<TeamUserState, FormData>(resetTeamUserPassword, { error: '' });
  return (
    <>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="users-link" disabled={pending}>{pending ? 'Resetting…' : 'New password'}</button>
      </form>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      <NewPassword state={state} />
    </>
  );
}
