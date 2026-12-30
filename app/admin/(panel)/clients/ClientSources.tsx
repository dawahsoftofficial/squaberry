import Link from 'next/link';
import { listApps } from '@/lib/app-registry';

/** Switches between the clients we manage and the customers each connected product reports. */
export default async function ClientSources({ current }: { current: string | null }) {
  return (
    <nav className="kind-tabs pa-sources" aria-label="Whose customers">
      <Link href="/admin/clients" aria-current={current === null ? 'page' : undefined}>Clients we manage</Link>
      {(await listApps()).map(app => <Link key={app.slug} href={`/admin/clients/apps/${app.slug}`} aria-current={current === app.slug ? 'page' : undefined}>{app.name}</Link>)}
    </nav>
  );
}
