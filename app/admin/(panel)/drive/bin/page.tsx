import type { Metadata } from 'next';
import Link from 'next/link';
import { after } from 'next/server';
import BinList from './BinList';
import AdminIcon from '../../AdminIcon';
import { hasFullAccess, requireAdmin } from '@/lib/auth';
import { listBin, sweepBin, viewerFor } from '@/lib/drive';

export const metadata: Metadata = { title: 'Bin' };

export default async function BinPage() {
  const access = await requireAdmin('drive');
  const items = await listBin(viewerFor(access));
  after(() => sweepBin().catch(error => console.error('The bin could not be cleared:', error instanceof Error ? error.message : error)));
  return (
    <>
      <div className="admin-head">
        <div>
          <p className="dv-crumb"><Link href="/admin/drive">Drive</Link><AdminIcon name="right" /><span>Bin</span></p>
          <div className="dv-title"><h1>Bin</h1></div>
          <p className="dv-lead">Deleted files and notes wait here for 30 days, then go for good. If a task or project is deleted, its files and notes come here too.</p>
        </div>
      </div>
      <BinList items={items} canEmpty={hasFullAccess(access)} />
    </>
  );
}
