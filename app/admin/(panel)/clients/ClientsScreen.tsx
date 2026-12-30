import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import { daysUntil, inDays, shortDate } from '../money';
import { DbError, Flash } from '../onboarding-ui';
import ClientSources from './ClientSources';
import ClientDetail, { clientTabs, type ClientTab } from './ClientDetail';
import { listClientsForProduct, type ClientListItem } from '@/lib/onboarding';
import { productName, products } from '@/lib/products';

// The Clients screen: a list of clients on the left (scoped to a product from the sidebar, filtered by
// status and search) and the selected client on the right. Below 1100px it is one column: the list on
// /admin/clients, the client on /admin/clients/[id] with a link back to the list.

export type ClientsSearch = { product?: string; status?: string; q?: string; tab?: string; done?: string; error?: string };
type Status = 'all' | 'active' | 'expired';

function scopeQuery(product: string | null, status: Status, q: string) {
  const query = new URLSearchParams();
  if (product) query.set('product', product);
  if (status !== 'all') query.set('status', status);
  if (q) query.set('q', q);
  return query.toString();
}

function listHref(product: string | null, status: Status, q: string) {
  const text = scopeQuery(product, status, q);
  return text ? `/admin/clients?${text}` : '/admin/clients';
}

function PaymentLine({ row, showProduct }: { row: ClientListItem; showProduct: boolean }) {
  const prefix = showProduct ? `${productName(row.product_slug)} · ` : '';
  if (row.client_status === 'expired') {
    const failed = row.failed_invoices > 0 ? ` · ${row.failed_invoices} failed ${row.failed_invoices === 1 ? 'payment' : 'payments'}` : '';
    return <small>{prefix}Subscription ended{failed}</small>;
  }
  if (!row.next_payment_at) return <small>{prefix}{row.billing === 'one_off' ? 'Paid once' : 'No payment date set'}</small>;
  const days = daysUntil(row.next_payment_at);
  const tone = days < 0 ? 'is-overdue' : days <= 7 ? 'is-soon' : undefined;
  return (
    <small className={tone}>
      {prefix}{days < 0 ? 'Payment overdue' : 'Next payment'} {shortDate(row.next_payment_at)} · {inDays(row.next_payment_at)}
    </small>
  );
}

export default async function ClientsScreen({ search, clientId }: { search: ClientsSearch; clientId?: number }) {
  const product = products.some(item => item.slug === search.product) ? search.product! : null;
  const status: Status = search.status === 'active' || search.status === 'expired' ? search.status : 'all';
  const q = String(search.q ?? '').trim().slice(0, 80);
  const tab: ClientTab = clientTabs.some(item => item.value === search.tab) ? (search.tab as ClientTab) : 'overview';

  let all: ClientListItem[] = [];
  let failed = false;
  try {
    all = await listClientsForProduct(product, 'all');
  } catch (error) {
    failed = true;
    console.error('Clients could not be loaded:', error instanceof Error ? error.message : error);
  }
  const needle = q.toLowerCase();
  const matching = needle ? all.filter(row => `${row.organisation} ${row.contact ?? ''}`.toLowerCase().includes(needle)) : all;
  const counts = {
    all: matching.length,
    active: matching.filter(row => row.client_status === 'active').length,
    expired: matching.filter(row => row.client_status === 'expired').length,
  };
  const rows = status === 'all' ? matching : matching.filter(row => row.client_status === status);
  const selected = clientId ?? rows[0]?.client_id ?? null;
  const scope = scopeQuery(product, status, q);
  const scopeName = product ? productName(product) : null;

  return (
    <>
      {!clientId && <ClientSources current={null} />}
      <div className="admin-head cl-head">
        <div>
          <p className="mono">Paying customers and their products</p>
          <h1>Clients{scopeName && <span className="cl-scope"> · {scopeName}</span>}</h1>
        </div>
        <form className="cl-search" action="/admin/clients" role="search">
          {product && <input type="hidden" name="product" value={product} />}
          {status !== 'all' && <input type="hidden" name="status" value={status} />}
          <label className="visually-hidden" htmlFor="client-search">Search clients</label>
          <input id="client-search" name="q" type="search" placeholder="Search clients" defaultValue={q} maxLength={80} />
        </form>
      </div>
      {failed && <DbError />}
      {!clientId && <Flash done={search.done} error={search.error} />}

      <div className={`cl-layout ${clientId ? 'is-detail' : 'is-index'}`}>
        <aside className="cl-list" aria-label="Clients">
          <nav className="kind-tabs cl-products" aria-label="Filter clients by product">
            <Link href={listHref(null, status, q)} aria-current={!product ? 'page' : undefined}>All products</Link>
            {products.map(item => (
              <Link key={item.slug} href={listHref(item.slug, status, q)} aria-current={product === item.slug ? 'page' : undefined}>{item.name}</Link>
            ))}
          </nav>
          <nav className="cl-chips" aria-label="Filter clients by status">
            {(['all', 'active', 'expired'] as const).map(value => (
              <Link key={value} href={listHref(product, value, q)} aria-current={status === value ? 'page' : undefined}>
                {value === 'all' ? 'All' : value === 'active' ? 'Active' : 'Expired'} <b>{counts[value]}</b>
              </Link>
            ))}
          </nav>
          {rows.length ? (
            <ul className="cl-items">
              {rows.map(row => (
                <li key={row.id}>
                  <Link
                    href={`/admin/clients/${row.client_id}${scope ? `?${scope}` : ''}`}
                    aria-current={row.client_id === selected ? 'true' : undefined}
                  >
                    <span className="cl-item-top">
                      <b>{row.organisation}</b>
                      <span className={`state-badge is-${row.client_status}`}>{row.client_status === 'active' ? 'Active' : 'Expired'}</span>
                    </span>
                    <PaymentLine row={row} showProduct={!product} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cl-list-empty">
              {q ? `No clients match “${q}”.` : status !== 'all' ? `No ${status} clients${scopeName ? ` for ${scopeName}` : ''}.` : `No clients${scopeName ? ` for ${scopeName}` : ''} yet.`}
            </p>
          )}
        </aside>

        <section className="cl-detail" aria-label="Selected client">
          {clientId && <p className="admin-back cl-back"><Link href={listHref(product, status, q)}>← All clients</Link></p>}
          {selected ? (
            <ClientDetail clientId={selected} tab={tab} scope={scope} done={clientId ? search.done : undefined} error={clientId ? search.error : undefined} />
          ) : (
            <div className="admin-empty cl-empty">
              <AdminIcon name="clients" />
              <h2>{all.length ? 'No client selected.' : 'No clients here yet.'}</h2>
              <p>{all.length ? 'Choose a client from the list.' : 'A query becomes a client when its payment comes in (through Stripe, or “Mark as paid”).'}</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
