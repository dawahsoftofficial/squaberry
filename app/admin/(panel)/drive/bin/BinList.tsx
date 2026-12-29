'use client';

import { useState } from 'react';
import { emptyBinAction, restoreAction } from '../../../drive-actions';
import AdminIcon from '../../AdminIcon';
import { fileIcon, Group } from '../DriveParts';
import { FileName, useDrive } from '../DriveShell';
import type { BinItem } from '@/lib/drive';

export default function BinList({ items, canEmpty }: { items: BinItem[]; canEmpty: boolean }) {
  const { toast } = useDrive();
  const [busy, setBusy] = useState<number | 'all' | null>(null);
  const [sure, setSure] = useState(false);

  async function restore(id: number) {
    setBusy(id);
    const back = await restoreAction(id).catch(() => null);
    setBusy(null);
    toast(!back ? 'It couldn’t be put back. Try again' : back.moved ? `Its old place has gone, so it’s now in ${back.where}` : 'Put back where it was');
  }
  async function empty() {
    if (!sure) { setSure(true); return; }
    setSure(false);
    setBusy('all');
    const done = await emptyBinAction().then(() => true, () => false);
    setBusy(null);
    toast(done ? 'The bin is empty' : 'The bin couldn’t be emptied. Try again');
  }

  const action = canEmpty && items.length > 0 && <button type="button" className={`admin-button is-small is-danger dv-btn${sure ? ' is-confirm' : ''}`} disabled={busy !== null} onBlur={() => setSure(false)} onClick={() => void empty()}>{sure ? `Click again to delete ${items.length === 1 ? 'it' : `all ${items.length}`} for good` : 'Empty the bin'}</button>;
  return (
    <Group title="Deleted" action={action}>
      {items.length ? (
        <ul className="dv-rows">
          {items.map(item => (
            <li key={item.id} className="dv-file">
              <span className="dv-thumb"><AdminIcon name={item.kind === 'note' ? 'note' : fileIcon(item.mime)} /></span>
              <div>
                {item.name ? <FileName file={{ name: item.name }} /> : <span className="dv-name">{item.title || 'Untitled note'}</span>}
                <span className="dv-meta">{item.kind === 'note' ? 'Note · ' : ''}{item.projectName}{item.placeName && `, ${item.placeName}`}{item.locked && ' (locked)'} · deleted by {item.by} · {item.daysLeft} {item.daysLeft === 1 ? 'day' : 'days'} left</span>
              </div>
              <span className="dv-file-actions"><button type="button" className="admin-button is-small dv-btn" disabled={busy !== null} onClick={() => void restore(item.id)}><AdminIcon name="undo" /> Put back</button></span>
            </li>
          ))}
        </ul>
      ) : <p className="dv-empty">The bin is empty.</p>}
    </Group>
  );
}
