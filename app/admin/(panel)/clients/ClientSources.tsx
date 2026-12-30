import Link from 'next/link';
import { connectedApps } from '@/lib/connected-apps';

/** Switches between the clients we manage and the customers our own products report. */
export default function ClientSources({ current }: { current: string | null }) {
  return (
    <nav className="kind-tabs pa-sources" aria-label="Whose customers">
      <Link href="/admin/clients" aria-current={current === null ? 'page' : undefined}>Clients we manage</Link>
      {connectedApps.map(app => <Link key={app.slug} href={`/admin/clients/apps/${app.slug}`} aria-current={current === app.slug ? 'page' : undefined}>{app.name}</Link>)}
    </nav>
  );
}
