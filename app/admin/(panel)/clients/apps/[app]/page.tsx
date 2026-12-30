import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { shortDate } from '../../../money';
import { DbError } from '../../../onboarding-ui';
import { formatDate } from '../../../format';
import ClientSources from '../../ClientSources';
import { accountNext, accountPrice, AccountBadge, moneyList } from '../account-ui';
import { openSections, requireAdmin } from '@/lib/auth';
import { getApp } from '@/lib/app-registry';
import { accountStatuses, accountStatusLabel, type AccountStatus } from '@/lib/connected-apps';
import { ACCOUNTS_PER_PAGE, appSummaries, listAccounts, type AppSummary } from '@/lib/product-accounts';

type Props = { params: Promise<{ app: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getApp((await params).app))?.name ?? 'Clients' };
}

/** The customers one of our own products has reported, with their plan and what's due. Read only. */
export default async function ProductAccountsPage({ params, searchParams }: Props) {
  const access = await requireAdmin('clients');
  const app = await getApp((await params).app);
  if (!app) notFound();
  const search = await searchParams;
  const status = accountStatuses.includes(search.status as AccountStatus) ? (search.status as AccountStatus) : null;
  const q = String(search.q ?? '').trim().slice(0, 80);
  const page = Math.min(10_000, Math.max(1, Math.floor(Number(search.page)) || 1));

  let summary: AppSummary | undefined;
  let list: Awaited<ReturnType<typeof listAccounts>> = { accounts: [], total: 0 };
  let failed = false;
  try {
    const [summaries, found] = await Promise.all([appSummaries(), listAccounts(app.slug, { status, q, page })]);
    summary = summaries.get(app.slug);
    list = found;
  } catch (error) {
    failed = true;
    console.error('Product accounts could not be loaded:', error instanceof Error ? error.message : error);
  }
  const href = (next: { status?: AccountStatus | null; page?: number }) => {
    const query = new URLSearchParams();
    const chosen = next.status === undefined ? status : next.status;
    if (chosen) query.set('status', chosen);
    if (q) query.set('q', q);
    if (next.page && next.page > 1) query.set('page', String(next.page));
    const text = query.toString();
    return `/admin/clients/apps/${app.slug}${text ? `?${text}` : ''}`;
  };
  const counts = summary?.byStatus;
  const pages = Math.ceil(list.total / ACCOUNTS_PER_PAGE);

  return (
    <>
      <ClientSources current={app.slug} />
      <div className="admin-head cl-head">
        <div>
          <p className="mono">{summary?.lastSync ? `Last report ${formatDate(summary.lastSync)}` : 'Reported by the product itself'}</p>
          <h1>{app.name}</h1>
        </div>
        <form className="cl-search" action={`/admin/clients/apps/${app.slug}`} role="search">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="visually-hidden" htmlFor="account-search">Search {app.name} customers</label>
          <input id="account-search" name="q" type="search" placeholder="Name or email" defaultValue={q} maxLength={80} />
        </form>
      </div>
      {failed && <DbError />}

      {!failed && summary?.total === 0 ? (
        <div className="ds-card ds-empty pa-empty">
          <h2>{app.name} hasn’t sent anything yet</h2>
          <p>{openSections(access).includes('api_keys')
            ? <>Its customers, plans and payments appear here once it’s connected. <Link className="ob-link" href="/admin/api-keys">Create its API key</Link></>
            : 'Its customers, plans and payments appear here once an Administrator connects it.'}</p>
        </div>
      ) : counts && (
        <>
          <dl className="pa-tiles">
            <div><dt>{app.customers}</dt><dd>{summary!.total.toLocaleString('en-GB')}</dd></div>
            <div><dt>Active</dt><dd>{counts.active.toLocaleString('en-GB')}</dd></div>
            <div><dt>On trial</dt><dd>{counts.trial.toLocaleString('en-GB')}</dd></div>
            <div className={counts.past_due ? 'is-late' : undefined}><dt>Payment due</dt><dd>{counts.past_due.toLocaleString('en-GB')}</dd></div>
            <div><dt>Paid in 30 days</dt><dd>{moneyList(summary!.paid30)}</dd></div>
          </dl>
          <nav className="cl-chips pa-chips" aria-label="Filter by status">
            <Link href={href({ status: null })} aria-current={!status ? 'page' : undefined}>All <b>{summary!.total}</b></Link>
            {accountStatuses.filter(value => counts[value] > 0 || value === status).map(value => (
              <Link key={value} href={href({ status: value })} aria-current={status === value ? 'page' : undefined}>{accountStatusLabel[value]} <b>{counts[value]}</b></Link>
            ))}
          </nav>
          {list.accounts.length ? (
            <ul className="ds-card pa-list">
              {list.accounts.map(account => {
                const next = accountNext(account);
                return (
                  <li key={account.id}>
                    <Link href={`/admin/clients/apps/${app.slug}/${account.id}`}>
                      <span className="pa-who"><b>{account.name}</b><small>{account.email ?? 'No email'}{account.users > 1 ? ` · ${account.users} people` : ''}</small></span>
                      <span className="pa-plan"><b>{account.plan ?? 'No plan'}</b><small>{accountPrice(account)}</small></span>
                      <AccountBadge status={account.status} />
                      <span className={`pa-next${next.late ? ' is-late' : ''}`}>{next.text}<small>{account.signed_up_at ? `Joined ${shortDate(account.signed_up_at)}` : ''}</small></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="ds-card ds-quiet">Nobody matches{q ? ` “${q}”` : ''}. <Link className="ob-link" href={`/admin/clients/apps/${app.slug}`}>Show everyone</Link></p>}
          {pages > 1 && (
            <nav className="pa-pages" aria-label="Pages">
              {page > 1 && <Link className="tk-tool" href={href({ page: page - 1 })}>Previous</Link>}
              <span>Page {page} of {pages}</span>
              {page < pages && <Link className="tk-tool" href={href({ page: page + 1 })}>Next</Link>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
