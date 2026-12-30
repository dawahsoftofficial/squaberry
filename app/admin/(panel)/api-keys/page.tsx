import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import { formatDate } from '../format';
import { DbError } from '../onboarding-ui';
import { CopyText, CreateKey, RevokeKey } from './KeyTools';
import { API_BASE, apiGuide } from '@/lib/api-guide';
import { listApiKeys, type ApiKey } from '@/lib/api-keys';
import { requireAdmin } from '@/lib/auth';
import { connectedApps } from '@/lib/connected-apps';
import { appSummaries, type AppSummary } from '@/lib/product-accounts';

export const metadata: Metadata = { title: 'API keys' };

export default async function ApiKeysPage() {
  await requireAdmin('api_keys');
  let keys: ApiKey[] = [];
  let summaries = new Map<string, AppSummary>();
  let failed = false;
  try {
    [keys, summaries] = await Promise.all([listApiKeys(), appSummaries()]);
  } catch (error) {
    failed = true;
    console.error('API keys could not be loaded:', error instanceof Error ? error.message : error);
  }
  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">Connect our products to this admin</p>
          <h1>API keys</h1>
        </div>
      </div>
      {failed && <DbError />}
      <div className="ds-grid">
        {connectedApps.map(app => {
          const mine = keys.filter(key => key.app === app.slug);
          const summary = summaries.get(app.slug);
          return (
            <section key={app.slug} className="ds-card ds-w6 ak-app" aria-labelledby={`app-${app.slug}`}>
              <header className="ds-card-head">
                <h2 id={`app-${app.slug}`}>{app.name}</h2>
                {summary?.lastSync
                  ? <span className="ds-status is-good"><AdminIcon name="check" /> Connected</span>
                  : <span className="ds-status">{mine.length ? 'Waiting for its first report' : 'Not connected'}</span>}
              </header>
              <p className="ds-quiet">
                <a className="ob-link" href={app.url} target="_blank" rel="noopener noreferrer">{app.url.replace('https://', '')}</a>
                {summary?.lastSync && <> · last report {formatDate(summary.lastSync)} · <Link className="ob-link" href={`/admin/clients/apps/${app.slug}`}>{summary.total} {summary.total === 1 ? 'account' : 'accounts'}</Link></>}
              </p>
              {mine.length > 0 && (
                <ul className="ak-keys">
                  {mine.map(key => (
                    <li key={key.id}>
                      <span><b>{key.name}</b> <code>sqk_…{key.hint}</code><small>Made by {key.created_by}, {formatDate(key.created_at)} · {key.last_used_at ? `last used ${formatDate(key.last_used_at)}` : 'not used yet'}</small></span>
                      <RevokeKey id={key.id} name={key.name} appName={app.name} />
                    </li>
                  ))}
                </ul>
              )}
              <CreateKey app={app.slug} appName={app.name} first={!mine.length} />
            </section>
          );
        })}

        <section className="ds-card ds-w12" aria-labelledby="ak-how">
          <header className="ds-card-head">
            <h2 id="ak-how"><AdminIcon name="file" /> How to connect a product</h2>
            <CopyText text={apiGuide} label="Copy the guide" />
          </header>
          <ol className="ak-steps">
            <li><b>Create a key</b> for the product above and copy it.</li>
            <li><b>Add it to that product’s server</b> as <code>SQUABERRY_API_KEY</code>. Keep it out of the website’s front end and git.</li>
            <li><b>Copy the guide</b> and give it to whoever works on that product, or to Claude in its project. It covers what to send and when.</li>
          </ol>
          <p className="ds-quiet">The address is <code>{API_BASE}</code>. To change a key without a gap, create a second one, put it on the server, then switch the old one off.</p>
          <details className="ak-guide"><summary>Read the guide here</summary><pre tabIndex={0}>{apiGuide}</pre></details>
        </section>
      </div>
    </>
  );
}
