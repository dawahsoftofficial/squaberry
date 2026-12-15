import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import CurrentInView from '../CurrentInView';
import { formatDate } from '../format';
import { meetingTime } from '../money';
import { DbError, Flash, initials, StageBadge } from '../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import { countQueries, isStage, listQueries, stageLabel, stages, type Query, type Stage } from '@/lib/onboarding';
import { productName, products } from '@/lib/products';

export const metadata: Metadata = { title: 'Queries' };

type Props = { searchParams: Promise<{ stage?: string; product?: string; done?: string }> };

function href(stage: Stage | 'all', product: string | null) {
  const query = new URLSearchParams();
  if (stage !== 'all') query.set('stage', stage);
  if (product) query.set('product', product);
  const text = query.toString();
  return text ? `/admin/queries?${text}` : '/admin/queries';
}

/** The most useful line for the "Updated" column, by stage. */
function when(query: Query) {
  if (query.stage === 'meeting_booked' && query.meeting_at) return { label: 'Meeting', value: meetingTime(query.meeting_at) };
  if (query.stage === 'in_progress' && query.payment_link_sent_at) return { label: 'Payment link sent', value: formatDate(query.payment_link_sent_at) };
  if (query.stage === 'contacted' && query.demo_sent_at) return { label: 'Demo sent', value: formatDate(query.demo_sent_at) };
  if (query.stage === 'unread') return { label: 'Received', value: formatDate(query.created_at) };
  return { label: 'Updated', value: formatDate(query.stage_changed_at ?? query.created_at) };
}

export default async function QueriesPage({ searchParams }: Props) {
  await requireAdmin('queries');
  const params = await searchParams;
  const stage: Stage | 'all' = isStage(params.stage) ? params.stage : 'all';
  const product = products.some(item => item.slug === params.product) ? params.product! : null;

  let queries: Query[] = [];
  let counts: Record<Stage | 'all', number> | null = null;
  try {
    [queries, counts] = await Promise.all([listQueries(stage, product), countQueries(product)]);
  } catch (error) {
    console.error('Queries could not be loaded:', error instanceof Error ? error.message : error);
  }
  const open = counts ? counts.unread + counts.contacted + counts.meeting_booked + counts.in_progress : 0;

  return (
    <>
      <div className="admin-head inbox-head">
        <div>
          <p className="mono">Product signups, from first contact to payment</p>
          <h1>Queries</h1>
        </div>
        <dl className="inbox-summary">
          <div><dt>Unread</dt><dd>{counts ? counts.unread : '—'}</dd></div>
          <div><dt>Open</dt><dd>{counts ? open : '—'}</dd></div>
          <div><dt>Paid</dt><dd>{counts ? counts.payment_done + counts.completed : '—'}</dd></div>
        </dl>
      </div>

      <Flash done={params.done} />
      {!counts && <DbError />}

      <div className="inbox-card queries-card">
        <div className="inbox-filters">
          <CurrentInView watch={`${stage}:${product ?? ''}`} />
          <nav className="admin-tabs" aria-label="Filter queries by stage">
            {(['all', ...stages] as const).map(value => (
              <Link key={value} href={href(value, product)} aria-current={stage === value ? 'page' : undefined}>
                {value === 'all' ? 'All' : stageLabel[value]} {counts && <span>{counts[value]}</span>}
              </Link>
            ))}
          </nav>
          <nav className="kind-tabs" aria-label="Filter queries by product">
            <Link href={href(stage, null)} aria-current={!product ? 'page' : undefined}>All products</Link>
            {products.map(item => (
              <Link key={item.slug} href={href(stage, item.slug)} aria-current={product === item.slug ? 'page' : undefined}>{item.name}</Link>
            ))}
          </nav>
        </div>

        {queries.length ? (
          <>
            <div className="enquiry-columns" aria-hidden="true">
              <span>Contact</span><span>Product</span><span>Stage</span><span>Latest</span>
            </div>
            <ul className="enquiry-list">
              {queries.map(query => {
                const latest = when(query);
                return (
                  <li key={query.id} className={`enquiry-row${query.stage === 'unread' ? ' is-new' : ''}`}>
                    <Link href={`/admin/queries/${query.id}`}>
                      <span className="enquiry-sender">
                        <span className="enquiry-avatar" aria-hidden="true">{initials(query.name)}</span>
                        <span className="enquiry-who">
                          <strong>{query.name}</strong>
                          <span>{query.company || query.email}</span>
                        </span>
                      </span>
                      <span className="enquiry-excerpt">
                        <strong><span className="product-badge">{productName(query.product)}</span> {query.topic}</strong>
                        <span>{query.message ? (query.message.length > 110 ? `${query.message.slice(0, 110)}…` : query.message) : query.source_page === 'Customer portal' ? 'From the customer portal.' : 'No message added.'}</span>
                      </span>
                      <StageBadge stage={query.stage} />
                      <span className="query-when"><span>{latest.label}</span><strong>{latest.value}</strong></span>
                      <AdminIcon name="right" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          counts && (
            <div className="admin-empty">
              <AdminIcon name="queries" />
              <h2>{stage === 'all' ? 'No queries yet.' : `Nothing in ${stageLabel[stage]}.`}</h2>
              <p>Signups from the product pages and requests from the customer portal land here.</p>
            </div>
          )
        )}
      </div>
    </>
  );
}
