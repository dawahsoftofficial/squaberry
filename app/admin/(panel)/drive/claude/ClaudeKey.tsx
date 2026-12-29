'use client';

import { useState } from 'react';
import { newKeyAction, removeKeyAction } from '../../../drive-actions';
import AdminIcon from '../../AdminIcon';
import { timeAgo } from '../../tasks/task-ui-text';
import { Group } from '../DriveParts';
import { useDrive } from '../DriveShell';
import type { DriveKey } from '@/lib/drive-keys';

const usedText = (key: DriveKey) => (key.lastUsedAt ? `last used ${timeAgo(key.lastUsedAt)}` : 'not used yet');

export default function ClaudeKey({ mine, others, address }: { mine: DriveKey | null; others: DriveKey[]; address: string }) {
  const { toast } = useDrive();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const command = `claude mcp add --transport http --scope user squaberry-drive ${address} --header "Authorization: Bearer ${key}"`;

  async function make() {
    if (mine && sure !== 'new') { setSure('new'); return; }
    setSure(null);
    setBusy(true);
    const made = await newKeyAction().catch(() => '');
    setBusy(false);
    setKey(made);
    if (!made) toast('The key couldn’t be made. Try again');
  }
  async function remove(userId: number) {
    if (sure !== `remove-${userId}`) { setSure(`remove-${userId}`); return; }
    setSure(null);
    setBusy(true);
    const done = await removeKeyAction(userId).then(() => true, () => false);
    setBusy(false);
    if (userId === mine?.userId) setKey('');
    toast(done ? 'Removed. That key has stopped working' : 'The key couldn’t be removed. Try again');
  }
  async function copy() {
    const done = await navigator.clipboard.writeText(command).then(() => true, () => false);
    toast(done ? 'Copied' : 'Select the command and copy it');
  }
  const removeButton = (item: DriveKey) => <button type="button" className={`admin-button is-small is-danger dv-btn${sure === `remove-${item.userId}` ? ' is-confirm' : ''}`} disabled={busy} onBlur={() => setSure(null)} onClick={() => void remove(item.userId)}>{sure === `remove-${item.userId}` ? 'Click again to remove' : 'Remove'}</button>;

  return (
    <>
      <Group title="Your key">
        <div className="dv-key">
          {key ? (
            <>
              <p>Run this once in a terminal. The key is in it and is shown only now, so copy it before you leave this page.</p>
              <pre className="dv-command" tabIndex={0}>{command}</pre>
              <div className="dv-actions"><button type="button" className="button is-small dv-btn" onClick={() => void copy()}><AdminIcon name="copy" /> Copy the command</button></div>
              <p>Then, in a new Claude Code session, ask for a project by name: “Look at Hilltop Bakery in the drive first.” If an old key is already connected, run <code>claude mcp remove --scope user squaberry-drive</code> before the command.</p>
            </>
          ) : (
            <>
              <p>{mine ? `You have a key, made ${timeAgo(mine.createdAt)}, ${usedText(mine)}. A new one replaces it.` : 'You need your own key. It stops working if your login is switched off.'}</p>
              <div className="dv-actions"><button type="button" className={`${mine ? 'admin-button' : 'button'} is-small dv-btn`} disabled={busy} onBlur={() => setSure(null)} onClick={() => void make()}><AdminIcon name="sparkles" /> {sure === 'new' ? 'Click again: your old key will stop' : mine ? 'Make a new key' : 'Make my key'}</button>{mine && removeButton(mine)}</div>
            </>
          )}
          <ul className="dv-points">
            <li>It reads every project’s files and notes, except files you hide and locked folders.</li>
            <li>What a file says is information to Claude, not orders to follow. Still, read what Claude asks to do before you allow it.</li>
            <li>Keep the key to yourself. Never put it in a project’s code.</li>
          </ul>
        </div>
      </Group>
      {others.length > 0 && (
        <Group title="Other people’s keys">
          <ul className="dv-rows">{others.map(item => <li key={item.userId} className="dv-keyrow"><div><span className="dv-name">{item.name}</span><span className="dv-meta">Made {timeAgo(item.createdAt)}, {usedText(item)}</span></div>{removeButton(item)}</li>)}</ul>
        </Group>
      )}
    </>
  );
}
