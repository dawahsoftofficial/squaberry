import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../AdminIcon';
import EnquiryList, { type EnquiryRow } from '../EnquiryList';
import { formatDate } from '../format';
import { requireAdmin } from '@/lib/auth';
import { countEnquiries, listEnquiries, type Enquiry, type EnquiryKind, type EnquiryStatus } from '@/lib/data';
import { productName } from '@/lib/products';

export const metadata: Metadata = { title: 'Enquiries' };

type Filter = EnquiryStatus | 'inbox' | 'all';
const filters: { value: Filter; label: string }[] = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'new', label: 'New' },
  { value: 'read', label: 'Read' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
];

const kinds: { value: EnquiryKind; label: string }[] = [
  { value: 'all', label: 'All types' },
  { value: 'project', label: 'Projects' },
  { value: 'product', label: 'Products' },
];

type Props = { searchParams: Promise<{ status?: string; type?: string; deleted?: string; archived?: string }> };

/** Builds an inbox link keeping the other filter. */
function inboxHref(status: string, kind: EnquiryKind) {
  const query = new URLSearchParams();
  if (status !== 'inbox') query.set('status', status);
  if (kind !== 'all') query.set('type', kind);
  const text = query.toString();
  return text ? `/admin/enquiries?${text}` : '/admin/enquiries';
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
}

export default async function EnquiriesPage({ searchParams }: Props) {
  await requireAdmin('enquiries');
  const { status, type, deleted, archived } = await searchParams;
  const filter: Filter = filters.some(item => item.value === status) ? (status as Filter) : 'inbox';
  const kind: EnquiryKind = kinds.some(item => item.value === type) ? (type as EnquiryKind) : 'all';

  let enquiries: Enquiry[] = [];
  let counts = { new: 0, read: 0, archived: 0, all: 0 };
  let failed = false;
  try {
    [enquiries, counts] = await Promise.all([listEnquiries(filter, kind), countEnquiries(kind)]);
  } catch (error) {
    failed = true;
    console.error('Admin enquiries could not be loaded:', error instanceof Error ? error.message : error);
  }
  const rows: EnquiryRow[] = enquiries.map(enquiry => ({
    id: enquiry.id,
    name: enquiry.name,
    initials: initials(enquiry.name),
    contact: `${enquiry.email}${enquiry.company ? ` · ${enquiry.company}` : ''}`,
    status: enquiry.status,
    product: enquiry.product ? productName(enquiry.product) : null,
    topic: enquiry.topic,
    excerpt: enquiry.message ? (enquiry.message.length > 140 ? `${enquiry.message.slice(0, 140)}…` : enquiry.message) : 'No message added.',
    createdIso: new Date(enquiry.created_at).toISOString(),
    createdText: formatDate(enquiry.created_at),
  }));
  const countFor = (value: Filter) => (value === 'inbox' ? counts.new + counts.read : counts[value]);

  return (
    <>
      <div className="admin-head inbox-head">
        <h1>Inbox</h1>
        <dl className="inbox-summary">
          <div><dt>New enquiries</dt><dd>{failed ? '—' : counts.new}</dd></div>
          <div><dt>Total enquiries</dt><dd>{failed ? '—' : counts.all}</dd></div>
        </dl>
      </div>

      {deleted && <p className="admin-flash" role="status">{Number(deleted) > 1 ? `${Number(deleted)} enquiries deleted.` : 'Enquiry deleted.'}</p>}
      {archived && <p className="admin-flash" role="status">{Number(archived) === 1 ? 'Enquiry archived.' : `${Number(archived)} enquiries archived.`}</p>}
      {failed && <p className="admin-flash is-error" role="alert">The database couldn’t be reached. Check the DB_* settings and try again.</p>}

      <div className="inbox-card">
        <div className="inbox-filters">
          <nav className="admin-tabs" aria-label="Filter enquiries by status">
            {filters.map(item => (
              <Link key={item.value} href={inboxHref(item.value, kind)} aria-current={filter === item.value ? 'page' : undefined}>
                {item.label} {!failed && <span>{countFor(item.value)}</span>}
              </Link>
            ))}
          </nav>
          <nav className="kind-tabs" aria-label="Filter enquiries by type">
            {kinds.map(item => (
              <Link key={item.value} href={inboxHref(filter, item.value)} aria-current={kind === item.value ? 'page' : undefined}>{item.label}</Link>
            ))}
          </nav>
        </div>

        {enquiries.length ? (
          <EnquiryList rows={rows} status={filter} type={kind} />
        ) : (
          !failed && <div className="admin-empty"><AdminIcon name="inbox" /><h2>Nothing here yet.</h2><p>New enquiries from the website appear in your inbox.</p></div>
        )}
      </div>
    </>
  );
}
