'use client';

import { useRef, useState } from 'react';
import AdminIcon from '../AdminIcon';
import { timeAgo, useMenu } from './task-ui';

// The address to forward emails to, at the top of Tasks (lib/email-tasks.ts turns them into tasks). `status`
// is only sent to the site admin and Administrators.

type Status = { checkedAt: number; problem: string; ignored: { count: number; reason: string } | null };

export default function EmailTask({ address, status }: { address: string; status: Status | null }) {
  const menu = useMenu<HTMLDivElement>();
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      field.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }
  return (
    <div className="tk-menu tk-speak-link" ref={menu.ref}>
      <button type="button" className="tk-tool" aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}><AdminIcon name="mail" /> Email a task</button>
      {menu.open && (
        <div className="tk-pop">
          <div className="tk-pop-text">
            <h2>Forward an email</h2>
            <p className="tk-quiet">Forward it to this address from the email you sign in with. It’s on the right board in a few minutes, files included, or under “No project” if it isn’t clear which. You get a reply with the link.</p>
          </div>
          <div className="tk-link">
            <input ref={field} readOnly value={address} aria-label="Address to forward to" onFocus={event => event.currentTarget.select()} />
            <div className="tk-link-actions">
              <button type="button" className="button is-small" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy address'}</button>
            </div>
          </div>
          <p className="tk-quiet">Write a line above the forward to say who it’s for, when it’s due or which project.</p>
          {status && (
            <p className="tk-quiet">
              {status.problem || (status.checkedAt ? `Inbox last checked ${timeAgo(new Date(status.checkedAt).toISOString())}.` : 'The inbox hasn’t been checked yet.')}
              {status.ignored && ` ${status.ignored.count === 1 ? 'One email wasn’t' : `${status.ignored.count} emails weren’t`} added this week. The latest: ${status.ignored.reason}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
