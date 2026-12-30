import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import { formatDate } from '../format';
import { DbError, initials } from '../onboarding-ui';
import ApiTabs from './ApiTabs';
import { CopyText, CreateKey, EditProduct, RevokeKey } from './KeyTools';
import { apiGuide } from '@/lib/api-guide';
import { listApiKeys, type ApiKey } from '@/lib/api-keys';
import { listApps } from '@/lib/app-registry';
import { requireAdmin } from '@/lib/auth';
import { appSummaries, type AppSummary } from '@/lib/product-accounts';

export const metadata: Metadata = { title: 'API keys' };

export default async function ApiKeysPage() {
  await requireAdmin('api_keys');
  const apps = await listApps();
  let keys: ApiKey[] = [];
  let summaries = new Map<string, AppSummary>();
  let failed = false;
  try {
    [keys, summaries] = await Promise.all([listApiKeys(), appSummaries()]);
  } catch (error) {
    failed = true;
    console.error('API keys could not be loaded:', error instanceof Error ? error.message : error);
  }
  const products = apps.map(({ slug, name, builtIn }) => ({ slug, name, builtIn }));
  return (
    <>
      <ApiTabs current="keys" />
      <div className="admin-head">
        <div>
          <p className="mono">Connect products to this admin</p>
          <h1>API keys</h1>
        </div>
        {!failed && <CreateKey products={products} primary />}
      </div>
      {failed && <DbError />}

      <ul className="ds-card ak-products">
        {apps.map(app => {
          const mine = keys.filter(key => key.app === app.slug);
          const summary = summaries.get(app.slug);
          return (
            <li key={app.slug}>
              <div className="ak-product">
                <span className="ak-badge" aria-hidden="true">{initials(app.name)}</span>
                <div className="ak-who">
                  <h2>{app.name}</h2>
                  <p>
                    {app.url ? <a href={app.url} target="_blank" rel="noopener noreferrer">{app.url.replace(/^https?:\/\//, '')}</a> : 'No website'}
                    {summary?.lastSync && <> · <Link href={`/admin/clients/apps/${app.slug}`}>{summary.total} {summary.total === 1 ? 'account' : 'accounts'}</Link> · last report {formatDate(summary.lastSync)}</>}
                  </p>
                </div>
                {summary?.lastSync
                  ? <span className="ds-status is-good"><AdminIcon name="check" /> Connected</span>
                  : <span className="ds-status">{mine.length ? 'Waiting for its first report' : 'Not connected'}</span>}
                <div className="ak-tools">
                  {!app.builtIn && <EditProduct slug={app.slug} name={app.name} url={app.url} accounts={summary?.total ?? 0} keys={mine.length} />}
                  {!failed && <CreateKey products={products} product={app.slug} label={mine.length ? 'Add a key' : 'Create key'} />}
                </div>
              </div>
              {mine.length > 0 && (
                <ul className="ak-keys">
                  {mine.map(key => (
                    <li key={key.id}>
                      <AdminIcon name="key" />
                      <span><b>{key.name}</b> <code>sqk_…{key.hint}</code><small>Made by {key.created_by}, {formatDate(key.created_at)} · {key.last_used_at ? `last used ${formatDate(key.last_used_at)}` : 'not used yet'}</small></span>
                      <RevokeKey id={key.id} name={key.name} appName={app.name} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <section className="ds-card ak-help" aria-labelledby="ak-how">
        <div>
          <h2 id="ak-how">New to this?</h2>
          <p className="ds-quiet">A key goes on the product’s server as <code>SQUABERRY_API_KEY</code>. The product then sends its customers and payments here. The documentation shows every request, with code to copy and a way to try each one.</p>
        </div>
        <div className="ak-tools">
          <CopyText text={apiGuide()} label="Copy the guide" />
          <Link className="ds-copy" href="/admin/api-keys/docs"><AdminIcon name="file" /> Open the documentation</Link>
        </div>
      </section>
    </>
  );
}
