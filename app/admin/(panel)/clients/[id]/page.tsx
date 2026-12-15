import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  addPortalUserAction,
  answerRequestAction,
  removePortalUserAction,
  saveClientAction,
  saveClientProduct,
  sendPortalInvite,
  setDomainVerifiedAction,
} from '../../../onboarding-actions';
import { formatDate } from '../../format';
import { billingLabel, daysUntil, inDays, londonDateInput, money, price, shortDate } from '../../money';
import CurrentInView from '../../CurrentInView';
import { Flash, initials } from '../../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import {
  getClient,
  listActivity,
  listClientProducts,
  listClientRequests,
  listInvoices,
  listPortalUsers,
  type ClientProduct,
} from '@/lib/onboarding';
import { productName } from '@/lib/products';

export const metadata: Metadata = { title: 'Client' };

const tabs = [
  { value: 'overview', label: 'Overview' },
  { value: 'subscription', label: 'Subscription' },
  { value: 'billing', label: 'Billing' },
  { value: 'instance', label: 'Instance & domain' },
  { value: 'branding', label: 'Branding' },
  { value: 'contacts', label: 'Contacts' },
  { value: 'requests', label: 'Requests' },
  { value: 'activity', label: 'Activity' },
  { value: 'notes', label: 'Notes' },
] as const;
type Tab = (typeof tabs)[number]['value'];

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; done?: string; error?: string }> };

const stageText = { payment: 'Setting up', training: 'Training', live: 'Live', paused: 'Paused' } as const;
const requestKind = { message: 'Message', call: 'Call request', upgrade: 'Upgrade', product: 'New product' } as const;
const requestStatus = { new: 'New', in_review: 'In review', answered: 'Answered', booked: 'Booked', closed: 'Closed' } as const;
const stripeDashboard = () => `https://dashboard.stripe.com/${process.env.STRIPE_SECRET_KEY?.startsWith('sk_live') ? '' : 'test/'}`;

function Hidden({ clientId, productId, tab }: { clientId: number; productId?: number; tab: Tab }) {
  return (
    <>
      <input type="hidden" name="client" value={clientId} />
      {productId && <input type="hidden" name="id" value={productId} />}
      <input type="hidden" name="tab" value={tab} />
    </>
  );
}

function hostOf(url: string | null) {
  if (!url) return null;
  try { return new URL(url).hostname; } catch { return null; }
}

function Due({ product }: { product: ClientProduct }) {
  if (!product.next_payment_at) return <>{product.billing === 'one_off' ? 'Paid once' : 'Not set'}</>;
  const days = daysUntil(product.next_payment_at);
  return <span className={`ob-due${days < 0 ? ' is-overdue' : days <= 7 ? ' is-soon' : ''}`}>{shortDate(product.next_payment_at)}<small>{inDays(product.next_payment_at)}</small></span>;
}

export default async function ClientPage({ params, searchParams }: Props) {
  await requireAdmin();
  const id = Number((await params).id);
  const client = Number.isInteger(id) && id > 0 ? await getClient(id) : null;
  if (!client) notFound();
  const query = await searchParams;
  const tab: Tab = tabs.some(item => item.value === query.tab) ? (query.tab as Tab) : 'overview';

  const [productsList, invoices, people, requests, activity] = await Promise.all([
    listClientProducts(client.id),
    listInvoices(client.id),
    listPortalUsers(client.id),
    listClientRequests(client.id),
    listActivity({ clientId: client.id }),
  ]);
  const openRequests = requests.filter(item => item.status === 'new' || item.status === 'in_review').length;
  const paid = invoices.filter(item => item.status === 'paid').reduce((sum, item) => sum + item.amount_pence, 0);

  return (
    <>
      <p className="admin-back"><Link href="/admin/clients">← All clients</Link></p>
      <div className="admin-head">
        <div>
          <p className="mono">Client #{client.id} · <span className={`state-badge is-${client.status}`}>{client.status === 'active' ? 'Active' : 'Expired'}</span></p>
          <h1>{client.organisation}</h1>
        </div>
        {client.enquiry_id && <Link className="admin-button" href={`/admin/queries/${client.enquiry_id}`}>Original query</Link>}
      </div>
      <Flash done={query.done} error={query.error} />

      <div className="ob-client-tabs">
        <CurrentInView watch={tab} />
        <nav className="admin-tabs" aria-label="Client sections">
          {tabs.map(item => (
            <Link key={item.value} href={`/admin/clients/${client.id}${item.value === 'overview' ? '' : `?tab=${item.value}`}`} aria-current={tab === item.value ? 'page' : undefined}>
              {item.label}
              {item.value === 'requests' && openRequests > 0 && <span>{openRequests}</span>}
              {item.value === 'contacts' && <span>{people.length}</span>}
            </Link>
          ))}
        </nav>
      </div>

      {tab === 'overview' && (
        <div className="ob-detail">
          <div className="ob-main">
            {productsList.map(product => (
              <section key={product.id} className="ob-card">
                <div className="ob-card-head">
                  <h2>{productName(product.product_slug)}</h2>
                  <span className={`state-badge is-${product.stage}`}>{stageText[product.stage]}</span>
                </div>
                <dl className="ob-facts">
                  <div><dt>Package</dt><dd>{product.package_name ?? '—'}<small>{product.plan_label}</small></dd></div>
                  <div><dt>Price</dt><dd>{price(product.amount_pence, product.billing, product.currency)}</dd></div>
                  <div><dt>Next payment</dt><dd><Due product={product} /></dd></div>
                  <div><dt>Started</dt><dd>{product.started_at ? shortDate(product.started_at) : '—'}</dd></div>
                  <div><dt>Live address</dt><dd>{product.live_url ? <a href={product.live_url} target="_blank" rel="noopener noreferrer">{hostOf(product.live_url)}</a> : 'Not live yet'}</dd></div>
                  <div><dt>Next step</dt><dd>{product.next_step ?? '—'}{product.next_step_at && <small>{formatDate(product.next_step_at)}</small>}</dd></div>
                </dl>
              </section>
            ))}
            {!productsList.length && <section className="ob-card"><p className="ob-note">No products yet.</p></section>}
          </div>
          <aside className="ob-side">
            <section className="ob-card">
              <h2 className="mono">At a glance</h2>
              <dl className="ob-facts is-stacked">
                <div><dt>Client since</dt><dd>{shortDate(client.created_at)}</dd></div>
                <div><dt>Paid to date</dt><dd>{money(paid)}</dd></div>
                <div><dt>Portal contacts</dt><dd>{people.length}{people[0] && <small>{people[0].name} ({people[0].email})</small>}</dd></div>
                <div><dt>Open requests</dt><dd>{openRequests}</dd></div>
                {client.referrer && <div><dt>Referred by</dt><dd>{client.referrer}</dd></div>}
              </dl>
            </section>
            <section className="ob-card">
              <h2 className="mono">Client details</h2>
              <form action={saveClientAction} className="ob-form">
                <Hidden clientId={client.id} tab="overview" />
                <div className="field">
                  <label htmlFor="organisation">Organisation</label>
                  <input id="organisation" name="organisation" required maxLength={160} defaultValue={client.organisation} />
                </div>
                <div className="field">
                  <label htmlFor="status">Status</label>
                  <select id="status" name="status" defaultValue={client.status}>
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                  </select>
                  <p className="field-hint">Stripe sets this too: a cancelled subscription marks the client expired.</p>
                </div>
                <button type="submit" className="button is-small">Save <span className="arrow" aria-hidden="true">✓</span></button>
              </form>
            </section>
          </aside>
        </div>
      )}

      {tab === 'subscription' && (
        <div className="ob-main">
          {productsList.map(product => (
            <section key={product.id} className="ob-card">
              <div className="ob-card-head">
                <h2>{productName(product.product_slug)}</h2>
                <span className="mono">{product.package_name} · {billingLabel(product.billing)}</span>
              </div>
              <dl className="ob-facts" style={{ marginBottom: 22 }}>
                <div><dt>Plan</dt><dd>{product.plan_label ?? '—'}</dd></div>
                <div><dt>Price</dt><dd>{price(product.amount_pence, product.billing, product.currency)}</dd></div>
                <div><dt>Next payment</dt><dd><Due product={product} /></dd></div>
                <div><dt>Stripe subscription</dt><dd>{product.stripe_subscription_id ? <a href={`${stripeDashboard()}subscriptions/${product.stripe_subscription_id}`} target="_blank" rel="noopener noreferrer">Open in Stripe</a> : 'None (one-off or paid by hand)'}</dd></div>
              </dl>
              <form action={saveClientProduct} className="ob-form">
                <Hidden clientId={client.id} productId={product.id} tab="subscription" />
                <div className="ob-form-row">
                  <div className="field">
                    <label htmlFor={`stage-${product.id}`}>Setup stage</label>
                    <select id={`stage-${product.id}`} name="stage" defaultValue={product.stage}>
                      <option value="payment">Setting up</option>
                      <option value="training">Training</option>
                      <option value="live">Live</option>
                      <option value="paused">Paused</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`due-${product.id}`}>Next payment date</label>
                    <input id={`due-${product.id}`} name="next_payment_at" type="date" defaultValue={londonDateInput(product.next_payment_at)} />
                  </div>
                </div>
                <div className="ob-form-row">
                  <div className="field">
                    <label htmlFor={`step-${product.id}`}>Next step (shown in the portal)</label>
                    <input id={`step-${product.id}`} name="next_step" maxLength={160} defaultValue={product.next_step ?? ''} placeholder="e.g. Training session" />
                  </div>
                  <div className="field">
                    <label htmlFor={`stepdate-${product.id}`}>On</label>
                    <input id={`stepdate-${product.id}`} name="next_step_date" type="date" defaultValue={londonDateInput(product.next_step_at)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`steptime-${product.id}`}>At (UK)</label>
                    <input id={`steptime-${product.id}`} name="next_step_time" type="time" defaultValue={product.next_step_at ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(product.next_step_at)) : ''} />
                  </div>
                </div>
                <p className="field-hint">Stripe keeps the next payment date up to date for subscriptions; change it here for payments taken by hand.</p>
                <div><button type="submit" className="button is-small">Save subscription <span className="arrow" aria-hidden="true">✓</span></button></div>
              </form>
            </section>
          ))}
        </div>
      )}

      {tab === 'billing' && (
        <section className="ob-table-card">
          <div className="inbox-filters">
            <h2 style={{ fontSize: 24 }}>Invoices</h2>
            {client.stripe_customer_id && <a className="ob-link" href={`${stripeDashboard()}customers/${client.stripe_customer_id}`} target="_blank" rel="noopener noreferrer">Open customer in Stripe ↗</a>}
          </div>
          {invoices.length ? (
            <table className="ob-table">
              <thead><tr><th>Invoice</th><th>Issued</th><th>Amount</th><th>Status</th><th>PDF</th></tr></thead>
              <tbody>
                {invoices.map(invoice => (
                  <tr key={invoice.id}>
                    <td className="is-wide">{invoice.description}<small>#{invoice.id}{invoice.stripe_invoice_id ? ' · Stripe' : ''}</small></td>
                    <td data-label="Issued">{shortDate(invoice.issued_at)}{invoice.paid_at && <small>Paid {shortDate(invoice.paid_at)}</small>}</td>
                    <td data-label="Amount" className="is-num">{money(invoice.amount_pence, invoice.currency)}</td>
                    <td data-label="Status"><span className={`state-badge is-${invoice.status}`}>{invoice.status[0].toUpperCase() + invoice.status.slice(1)}</span></td>
                    <td data-label="PDF">{invoice.pdf_url ? <a className="ob-link" href={invoice.pdf_url} target="_blank" rel="noopener noreferrer">Download</a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="ob-empty">No invoices yet.</p>}
        </section>
      )}

      {tab === 'instance' && (
        <div className="ob-main">
          {productsList.map(product => {
            const host = hostOf(product.live_url);
            return (
              <section key={product.id} className="ob-card">
                <div className="ob-card-head">
                  <h2>{productName(product.product_slug)}</h2>
                  {product.custom_domain && <span className={`state-badge is-${product.domain_verified_at ? 'active' : 'soon'}`}>{product.domain_verified_at ? 'Domain connected' : 'Waiting for DNS'}</span>}
                </div>
                <form action={saveClientProduct} className="ob-form">
                  <Hidden clientId={client.id} productId={product.id} tab="instance" />
                  <div className="ob-form-row">
                    <div className="field">
                      <label htmlFor={`live-${product.id}`}>Live address</label>
                      <input id={`live-${product.id}`} name="live_url" type="url" maxLength={500} placeholder="https://" defaultValue={product.live_url ?? ''} />
                    </div>
                    <div className="field">
                      <label htmlFor={`admin-${product.id}`}>Their admin address</label>
                      <input id={`admin-${product.id}`} name="admin_url" type="url" maxLength={500} placeholder="https://" defaultValue={product.admin_url ?? ''} />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor={`domain-${product.id}`}>Custom domain <span className="optional">(optional)</span></label>
                    <input id={`domain-${product.id}`} name="custom_domain" maxLength={253} placeholder="e.g. donate.charity.org.uk" defaultValue={product.custom_domain ?? ''} />
                  </div>
                  <div><button type="submit" className="button is-small">Save instance <span className="arrow" aria-hidden="true">✓</span></button></div>
                </form>
                {product.custom_domain && (
                  <div style={{ display: 'grid', gap: 12, marginTop: 22 }}>
                    <p className="ob-note">Ask the client to add this DNS record, then mark the domain connected once it resolves:</p>
                    <pre className="ob-dns">{`Type   CNAME\nName   ${product.custom_domain}\nValue  ${host ?? 'the instance’s host (add the live address first)'}`}</pre>
                    <form action={setDomainVerifiedAction}>
                      <Hidden clientId={client.id} productId={product.id} tab="instance" />
                      <input type="hidden" name="verified" value={product.domain_verified_at ? 'no' : 'yes'} />
                      <button type="submit" className="admin-button is-small" style={{ width: 'auto' }}>{product.domain_verified_at ? 'Mark as not connected' : 'Mark domain connected'}</button>
                    </form>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {tab === 'branding' && (
        <div className="ob-main">
          <p className="ob-note">White-label settings for the client’s own product. The customer portal itself stays unbranded.</p>
          {productsList.map(product => {
            const colours = product.theme_colours?.split(',').filter(Boolean) ?? [];
            return (
              <section key={product.id} className="ob-card">
                <h2>{productName(product.product_slug)}</h2>
                <div className="ob-detail" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
                  <form action={saveClientProduct} className="ob-form">
                    <Hidden clientId={client.id} productId={product.id} tab="branding" />
                    <div className="field">
                      <label htmlFor={`logo-${product.id}`}>Logo address</label>
                      <input id={`logo-${product.id}`} name="logo_url" type="url" maxLength={500} placeholder="https://…/logo.svg" defaultValue={product.logo_url ?? ''} />
                    </div>
                    <div className="field">
                      <label htmlFor={`colours-${product.id}`}>Theme colours</label>
                      <input id={`colours-${product.id}`} name="theme_colours" maxLength={120} placeholder="#1B4D3E, #F2C14E, #FFFFFF" defaultValue={colours.join(', ')} aria-describedby={`colours-hint-${product.id}`} />
                      <p className="field-hint" id={`colours-hint-${product.id}`}>Up to five, primary first.</p>
                    </div>
                    <div><button type="submit" className="button is-small">Save branding <span className="arrow" aria-hidden="true">✓</span></button></div>
                  </form>
                  <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
                    {product.logo_url ? <img className="ob-logo" src={product.logo_url} alt={`${client.organisation} logo`} /> : <p className="ob-note">No logo yet.</p>}
                    {colours.length > 0 && (
                      <ul className="ob-swatches" aria-label="Theme colours">
                        {colours.map(colour => <li key={colour}><i style={{ background: colour }} aria-hidden="true" />{colour.toUpperCase()}</li>)}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {tab === 'contacts' && (
        <div className="ob-detail">
          <section className="ob-card">
            <h2>Portal access</h2>
            {people.length ? (
              <ul className="ob-people">
                {people.map(person => (
                  <li key={person.id}>
                    <span className="enquiry-avatar" aria-hidden="true">{initials(person.name)}</span>
                    <div>
                      <strong>{person.name} {person.role === 'owner' && <span className="product-badge">Owner</span>}</strong>
                      <span>{person.email}{person.phone ? ` · ${person.phone}` : ''}</span>
                      <span style={{ display: 'block' }}>{person.last_sign_in_at ? `Last signed in ${formatDate(person.last_sign_in_at)}` : 'Hasn’t signed in yet'}</span>
                    </div>
                    <div className="ob-buttons">
                      <form action={sendPortalInvite}>
                        <Hidden clientId={client.id} productId={person.id} tab="contacts" />
                        <button type="submit" className="ob-link">Send portal invite</button>
                      </form>
                      {person.role !== 'owner' && (
                        <form action={removePortalUserAction}>
                          <Hidden clientId={client.id} productId={person.id} tab="contacts" />
                          <button type="submit" className="ob-link is-danger">Remove</button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="ob-note">No one has portal access yet.</p>}
          </section>
          <aside className="ob-side">
            <section className="ob-card">
              <h2>Add a contact</h2>
              <form action={addPortalUserAction} className="ob-form">
                <Hidden clientId={client.id} tab="contacts" />
                <div className="field">
                  <label htmlFor="person-name">Name</label>
                  <input id="person-name" name="name" required maxLength={120} autoComplete="off" />
                </div>
                <div className="field">
                  <label htmlFor="person-email">Email</label>
                  <input id="person-email" name="email" type="email" required maxLength={254} autoComplete="off" />
                </div>
                <label className="ob-check"><input type="checkbox" name="invite" defaultChecked /> Email them a portal invite now</label>
                <button type="submit" className="button is-small">Add contact <span className="arrow" aria-hidden="true">+</span></button>
              </form>
            </section>
          </aside>
        </div>
      )}

      {tab === 'requests' && (
        <section className="ob-card">
          <h2>Requests from the portal</h2>
          {requests.length ? requests.map(request => (
            <article key={request.id} className="ob-request">
              <p className="mono">{requestKind[request.kind]}{request.product_slug ? ` · ${productName(request.product_slug)}` : ''} · {formatDate(request.created_at)} · <span className={`state-badge is-${request.status}`}>{requestStatus[request.status]}</span></p>
              <h3>{request.subject}</h3>
              <p>{request.message || 'No message.'}</p>
              {request.author && <p className="ob-note" style={{ marginTop: 6 }}>From {request.author} ({request.author_email})</p>}
              {request.reply && <p className="ob-reply">{request.reply}</p>}
              <details className="ob-action" style={{ marginTop: 12 }}>
                <summary>{request.reply ? 'Update the reply' : 'Reply'}</summary>
                <form action={answerRequestAction}>
                  <Hidden clientId={client.id} productId={request.id} tab="requests" />
                  <div className="field">
                    <label htmlFor={`reply-${request.id}`}>Reply (shown in their portal)</label>
                    <textarea id={`reply-${request.id}`} name="reply" maxLength={3000} defaultValue={request.reply ?? ''} />
                  </div>
                  <div className="field">
                    <label htmlFor={`rstatus-${request.id}`}>Status</label>
                    <select id={`rstatus-${request.id}`} name="status" defaultValue={request.status === 'new' ? 'answered' : request.status}>
                      {Object.entries(requestStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </div>
                  <div><button type="submit" className="button is-small">Save <span className="arrow" aria-hidden="true">✓</span></button></div>
                </form>
              </details>
            </article>
          )) : <p className="ob-note">No requests yet. Messages, call requests and upgrades from the portal appear here.</p>}
        </section>
      )}

      {tab === 'activity' && (
        <section className="ob-card">
          <h2>Activity</h2>
          {activity.length ? (
            <ol className="ob-timeline">
              {activity.map(entry => (
                <li key={entry.id}>
                  <strong>{entry.action.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())}{entry.detail ? `: ${entry.detail}` : ''}</strong>
                  <span>{entry.actor} · {formatDate(entry.created_at)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="ob-note">Nothing yet.</p>}
        </section>
      )}

      {tab === 'notes' && (
        <section className="ob-card" style={{ maxWidth: 860 }}>
          <h2>Notes</h2>
          <form action={saveClientAction} className="ob-form">
            <Hidden clientId={client.id} tab="notes" />
            <div className="field">
              <label htmlFor="notes">Private team notes (never shown to the client)</label>
              <textarea id="notes" name="notes" maxLength={5000} style={{ minHeight: 260 }} defaultValue={client.notes ?? ''} />
            </div>
            <div><button type="submit" className="button is-small">Save notes <span className="arrow" aria-hidden="true">✓</span></button></div>
          </form>
        </section>
      )}
    </>
  );
}
