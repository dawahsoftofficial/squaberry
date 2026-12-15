import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import CurrentInView from '../CurrentInView';
import { daysUntil, inDays, price, shortDate } from '../money';
import { DbError, Flash } from '../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import { countClients, listClientsForProduct, type ClientListItem } from '@/lib/onboarding';
import { productName, products } from '@/lib/products';

export const metadata: Metadata = { title: 'Clients' };

type Status = 'all' | 'active' | 'expired';
type Props = { searchParams: Promise<{ product?: string; status?: string; done?: string }> };

function href(product: string | null, status: Status) {
  const query = new URLSearchParams();
  if (product) query.set('product', product);
  if (status !== 'all') query.set('status', status);
  const text = query.toString();
  return text ? `/admin/clients?${text}` : '/admin/clients';
}

const stageText = { payment: 'Setting up', training: 'Training', live: 'Live', paused: 'Paused' } as const;

function NextPayment({ row }: { row: ClientListItem }) {
  if (row.client_status === 'expired') return <span className="ob-due">—</span>;
  if (!row.next_payment_at) return <span className="ob-due">{row.billing === 'one_off' ? 'Paid once' : '—'}</span>;
  const days = daysUntil(row.next_payment_at);
  const tone = days < 0 ? ' is-overdue' : days <= 7 ? ' is-soon' : '';
  return (
    <span className={`ob-due${tone}`}>
      {shortDate(row.next_payment_at)}
      <small>{days < 0 ? `Overdue, ${inDays(row.next_payment_at)}` : inDays(row.next_payment_at)}</small>
    </span>
  );
}

export default async function ClientsPage({ searchParams }: Props) {
  await requireAdmin();
  const params = await searchParams;
  const product = products.some(item => item.slug === params.product) ? params.product! : null;
  const status: Status = params.status === 'active' || params.status === 'expired' ? params.status : 'all';

  let rows: ClientListItem[] = [];
  let counts: Awaited<ReturnType<typeof countClients>> | null = null;
  try {
    [rows, counts] = await Promise.all([listClientsForProduct(product, status), countClients()]);
  } catch (error) {
    console.error('Clients could not be loaded:', error instanceof Error ? error.message : error);
  }
  const dueSoon = rows.filter(row => row.client_status === 'active' && row.next_payment_at && daysUntil(row.next_payment_at) <= 7).length;

  return (
    <>
      <div className="admin-head inbox-head">
        <div>
          <p className="mono">Paying customers and their products</p>
          <h1>Clients</h1>
        </div>
        <dl className="inbox-summary">
          <div><dt>Active</dt><dd>{counts ? counts.active : '—'}</dd></div>
          <div><dt>Expired</dt><dd>{counts ? counts.expired : '—'}</dd></div>
          <div><dt>Due in 7 days</dt><dd>{counts ? dueSoon : '—'}</dd></div>
        </dl>
      </div>
      <Flash done={params.done} />
      {!counts && <DbError />}

      <div className="ob-table-card">
        <div className="inbox-filters">
          <CurrentInView watch={`${product ?? ''}:${status}`} />
          <nav className="admin-tabs" aria-label="Filter clients by product">
            <Link href={href(null, status)} aria-current={!product ? 'page' : undefined}>All products</Link>
            {products.map(item => (
              <Link key={item.slug} href={href(item.slug, status)} aria-current={product === item.slug ? 'page' : undefined}>
                {item.name} {counts && <span>{counts.byProduct.get(item.slug) ?? 0}</span>}
              </Link>
            ))}
          </nav>
          <nav className="kind-tabs" aria-label="Filter clients by status">
            {(['all', 'active', 'expired'] as const).map(value => (
              <Link key={value} href={href(product, value)} aria-current={status === value ? 'page' : undefined}>{value === 'all' ? 'All' : value === 'active' ? 'Active' : 'Expired'}</Link>
            ))}
          </nav>
        </div>

        {rows.length ? (
          <table className="ob-table">
            <thead>
              <tr><th>Client</th><th>Product</th><th>Plan</th><th>Status</th><th>Next payment</th><th>Setup</th></tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <td className="is-wide">
                    <Link className="ob-row-link" href={`/admin/clients/${row.client_id}`}>{row.organisation}</Link>
                    <small>{row.contact ?? 'No portal contact yet'}{row.failed_invoices > 0 ? ` · ${row.failed_invoices} failed payment${row.failed_invoices === 1 ? '' : 's'}` : ''}</small>
                  </td>
                  <td data-label="Product"><span className="product-badge">{productName(row.product_slug)}</span></td>
                  <td data-label="Plan" className="is-num">{row.package_name ?? '—'}<small>{price(row.amount_pence, row.billing, row.currency)}</small></td>
                  <td data-label="Status"><span className={`state-badge is-${row.client_status}`}>{row.client_status === 'active' ? 'Active' : 'Expired'}</span></td>
                  <td data-label="Next payment" className="is-num"><NextPayment row={row} /></td>
                  <td data-label="Setup"><span className={`state-badge is-${row.stage}`}>{stageText[row.stage]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          counts && (
            <div className="admin-empty">
              <AdminIcon name="clients" />
              <h2>No clients here yet.</h2>
              <p>A query becomes a client when its payment comes in (through Stripe, or “Mark as paid”).</p>
            </div>
          )
        )}
      </div>
    </>
  );
}
