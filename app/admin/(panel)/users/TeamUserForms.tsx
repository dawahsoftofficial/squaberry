'use client';

import { useActionState, useState } from 'react';
import { addTeamUser, sendTeamLink, type TeamUserState } from '../../actions';
import { teamRoleLabels, teamRoleSummaries, type TeamRole } from '@/lib/team-roles';

function Sent({ state, kind }: { state: TeamUserState; kind: 'invite' | 'link' }) {
  if (!state.sent) return null;
  return (
    <div className="users-password" role="status">
      {state.sent.link ? (
        <>
          <p>The email to <strong>{state.sent.email}</strong> couldn’t be sent. Send them this link another way; it works once, for 48 hours:</p>
          <code>{state.sent.link}</code>
        </>
      ) : (
        <p>{kind === 'invite' ? 'Invite' : 'Link'} sent to <strong>{state.sent.name}</strong> ({state.sent.email}). It works once, for 48 hours.</p>
      )}
    </div>
  );
}

export function AddTeamUserForm({ roles }: { roles: TeamRole[] }) {
  const [state, action, pending] = useActionState<TeamUserState, FormData>(addTeamUser, { error: '' });
  const [role, setRole] = useState<TeamRole>(roles.includes('business_developer') ? 'business_developer' : roles[0]);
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
          <label htmlFor="user-role">Role</label>
          <select id="user-role" name="role" value={role} onChange={event => setRole(event.target.value as TeamRole)} aria-describedby="user-role-hint">
            {roles.map(value => <option key={value} value={value}>{teamRoleLabels[value]}</option>)}
          </select>
          <p className="field-hint" id="user-role-hint">Opens: {teamRoleSummaries[role]}</p>
        </div>
        {state.error && <p className="field-error" role="alert">{state.error}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Send invite'} <span className="arrow" aria-hidden="true">↗</span>
        </button>
        <p className="field-hint">They get an email with a link to choose their own password and sign up.</p>
      </form>
      <Sent state={state} kind="invite" />
    </>
  );
}

export function SendLinkButton({ id, signedUp }: { id: number; signedUp: boolean }) {
  const [state, action, pending] = useActionState<TeamUserState, FormData>(sendTeamLink, { error: '' });
  return (
    <>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="users-link" disabled={pending}>{pending ? 'Sending…' : signedUp ? 'Send password reset' : 'Resend invite'}</button>
      </form>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      <Sent state={state} kind="link" />
    </>
  );
}
