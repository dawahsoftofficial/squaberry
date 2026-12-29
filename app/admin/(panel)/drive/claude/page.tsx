import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import ClaudeKey from './ClaudeKey';
import AdminIcon from '../../AdminIcon';
import { Group } from '../DriveParts';
import { timeAgo } from '../../tasks/task-ui-text';
import { hasFullAccess, requireAdmin } from '@/lib/auth';
import { keyOwner, listClaudeReads, listDriveKeys } from '@/lib/drive-keys';
import { siteUrl } from '@/lib/seo';

export const metadata: Metadata = { title: 'Connect Claude' };

export default async function ConnectClaudePage() {
  const access = await requireAdmin('drive');
  const me = keyOwner(access);
  const lead = hasFullAccess(access);
  const [keys, reads] = await Promise.all([listDriveKeys(lead ? undefined : me), listClaudeReads(lead ? undefined : me)]);
  const address = process.env.NODE_ENV === 'production' ? siteUrl : `http://${(await headers()).get('host')}`;
  return (
    <>
      <div className="admin-head">
        <div>
          <p className="dv-crumb"><Link href="/admin/drive">Drive</Link><AdminIcon name="right" /><span>Connect Claude</span></p>
          <div className="dv-title"><h1>Connect Claude</h1></div>
          <p className="dv-lead">Lets Claude Code on your computer read the drive while you work on a project. It can look, but never add, change or delete.</p>
        </div>
      </div>
      <div className="dv-stack dv-narrow">
        <ClaudeKey mine={keys.find(key => key.userId === me) ?? null} others={keys.filter(key => key.userId !== me)} address={`${address}/api/drive/mcp`} />
        <Group title="What Claude opened" sub={lead ? 'with anyone’s key, latest first' : 'with your key, latest first'}>
          {reads.length ? (
            <ul className="dv-rows">
              {reads.map(read => <li key={read.id} className="dv-read"><span className="dv-name">{read.item}</span><span className="dv-meta">{read.project} · {read.name} · {timeAgo(read.at)}</span></li>)}
            </ul>
          ) : <p className="dv-empty">Nothing yet.</p>}
        </Group>
      </div>
    </>
  );
}
