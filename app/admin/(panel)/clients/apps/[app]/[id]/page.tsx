import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDate } from '../../../../format';
import { money, shortDate } from '../../../../money';
import { accountNext, accountPrice, AccountBadge, moneyList } from '../../account-ui';
import { requireAdmin } from '@/lib/auth';
import { getApp } from '@/lib/app-registry';
import { getAccount, type Money } from '@/lib/product-accounts';

type Props = { params: Promise<{ app: string; id: string }> };

export const metadata: Metadata = { title: 'Customer' };

export default async function ProductAccountPage({ params }: Props) {
  await requireAdmin('clients');
  const { app: slug, id } = await params;
  const app = await getApp(slug);
  const found = app && /^\d{1,9}$/.test(id) ? await getAccount(app.slug, Number(id)) : null;
  if (!app || !found) notFound();
  const { account, users, invoices } = found;
  const next = accountNext(account);
  const paid = [...invoices.filter(invoice => invoice.status === 'paid').reduce((sums, invoice) => sums.set(invoice.currency, (sums.get(invoice.currency) ?? 0) + invoice.amount), new Map<string, number>())]
    .map(([currency, amount]): Money => ({ currency, amount }));
  return (
    <>
      <p className="admin-back"><Link href={`/admin/clients/apps/${app.slug}`}>← {app.name}</Link></p>
      <div className="admin-head">
        <div>
          <p className="mono">{app.name}{account.signed_up_at ? ` · joined ${shortDate(account.signed_up_at)}` : ''}</p>
          <h1>{account.name}</h1>
          <p className="admin-muted pa-contact">{account.email && <a href={`mailto:${account.email}`}>{account.email}</a>}{account.phone && <a href={`tel:${account.phone.replace(/[^\d+]/g, '')}`}>{account.phone}</a>}</p>
        </div>
        {account.admin_url && <a className="tk-tool" href={account.admin_url} target="_blank" rel="noopener noreferrer">Open in {app.name} ↗</a>}
      </div>

      <dl className="pa-tiles">
        <div><dt>Status</dt><dd><AccountBadge status={account.status} /></dd></div>
        <div><dt>Plan</dt><dd>{account.plan ?? 'No plan'}</dd></div>
        <div><dt>Price</dt><dd>{accountPrice(account)}</dd></div>
        <div className={next.late ? 'is-late' : undefined}><dt>What’s next</dt><dd>{next.text}</dd></div>
        <div><dt>Paid to date</dt><dd>{moneyList(paid)}</dd></div>
      </dl>

      <div className="ds-grid">
        <section className="ds-card ds-w8">
          <header className="ds-card-head"><h2>Payments</h2></header>
          {invoices.length ? (
            <div className="ds-scroll">
              <table className="ds-team">
                <thead><tr><th scope="col">Date</th><th scope="col">For</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Invoice</span></th></tr></thead>
                <tbody>
                  {invoices.map(invoice => (
                    <tr key={invoice.id}>
                      <td>{shortDate(invoice.issued_at)}</td>
                      <td className="pa-for">{invoice.description ?? invoice.external_id}</td>
                      <td>{money(invoice.amount, invoice.currency)}</td>
                      <td><span className={`state-badge is-${invoice.status === 'refunded' ? 'void' : invoice.status}`}>{invoice.status[0].toUpperCase() + invoice.status.slice(1)}</span></td>
                      <td>{invoice.url && <a className="ob-link" href={invoice.url} target="_blank" rel="noopener noreferrer">Open ↗</a>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="ds-quiet">No payments reported yet.</p>}
        </section>
        <section className="ds-card ds-w4">
          <header className="ds-card-head"><h2>People</h2></header>
          {users.length ? (
            <ul className="ds-rows pa-people">
              {users.map(user => <li key={user.id}><span><b>{user.name ?? user.email ?? 'No name'}</b>{user.name && user.email && <small>{user.email}</small>}<small>{[user.role, user.last_seen_at && `last seen ${shortDate(user.last_seen_at)}`].filter(Boolean).join(' · ')}</small></span></li>)}
            </ul>
          ) : <p className="ds-quiet">No people reported yet.</p>}
        </section>
      </div>
      <p className="ds-quiet pa-foot">Reported by {app.name} {formatDate(account.synced_at)}. To change anything, change it in {app.name}. Its id there is <code>{account.external_id}</code>.</p>
    </>
  );
}
