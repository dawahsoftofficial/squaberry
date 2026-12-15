import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bookMeeting, cancelQueryAction, markPaid, moveQueryStage, sendDemoEmail, sendPaymentLink } from '../../../onboarding-actions';
import { formatDate } from '../../format';
import { londonDateInput, meetingTime, money, price } from '../../money';
import { Flash, StageBadge } from '../../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import { getQuery, listActivity, listPackages, listProductSettings, stageLabel, type Activity, type Package, type Stage } from '@/lib/onboarding';
import { productName, products } from '@/lib/products';
import { stripeConfigured } from '@/lib/stripe';

export const metadata: Metadata = { title: 'Query' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string }> };

const track: Stage[] = ['unread', 'contacted', 'meeting_booked', 'in_progress', 'payment_done', 'completed'];

const nextStep: Record<Stage, { title: string; text: string }> = {
  unread: { title: 'Get in touch', text: 'Send them the demo so they can try the product, then book a call.' },
  contacted: { title: 'Book a meeting', text: 'Agree a time to talk it through and note it here.' },
  meeting_booked: { title: 'After the meeting', text: 'Move it to In progress while you agree the package, set up and migrate data, or send the payment link straight away.' },
  in_progress: { title: 'Take payment', text: 'Send the payment link for the agreed package. When it’s paid, the client and their portal account are set up for you.' },
  payment_done: { title: 'Onboard the client', text: 'Payment is in. Run the training and go live from the client’s page, then mark this query completed.' },
  completed: { title: 'All done', text: 'This client is live. Manage them from Clients.' },
  cancelled: { title: 'Cancelled', text: 'Reopen it if they come back.' },
};

const activityText: Record<string, string> = {
  stage: 'Stage changed',
  demo_email: 'Demo link sent',
  meeting: 'Meeting booked',
  payment_link: 'Payment link sent',
  portal_invite: 'Portal invite sent',
};

function describe(entry: Activity) {
  if (entry.action === 'demo_email') return `Demo link sent: ${productName(entry.detail ?? '')}`;
  if (entry.action === 'meeting' && entry.detail) return `Meeting booked for ${meetingTime(entry.detail)}`;
  if (entry.action === 'stage') return entry.detail ?? 'Stage changed';
  if (entry.action === 'portal_invite') return `Portal invite sent to ${entry.detail}`;
  return activityText[entry.action] ?? entry.action.replace(/_/g, ' ');
}

/** Extra answers from the signup form: JSON object, or plain text. */
function answers(raw: string | null): [string, string][] | string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return Object.entries(parsed).map(([key, value]) => [key, String(value)]);
  } catch {}
  return raw;
}

function PlanOptions({ packages }: { packages: Package[] }) {
  return (
    <>
      {packages.map(pkg => (
        <optgroup key={pkg.id} label={pkg.name}>
          {pkg.plans.filter(plan => plan.active).map(plan => (
            <option key={plan.id} value={plan.id}>{plan.label}: {price(plan.amount_pence, plan.billing, plan.currency)}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export default async function QueryPage({ params, searchParams }: Props) {
  await requireAdmin('queries');
  const id = Number((await params).id);
  const query = Number.isInteger(id) && id > 0 ? await getQuery(id) : null;
  if (!query) notFound();
  const { done, error } = await searchParams;
  const [activity, packages, settings] = await Promise.all([listActivity({ enquiryId: query.id }), listPackages(query.product), listProductSettings()]);

  const product = productName(query.product);
  const back = `/admin/queries/${query.id}`;
  const step = nextStep[query.stage];
  const current = track.indexOf(query.stage);
  const sellable = packages.filter(pkg => pkg.status !== 'hidden' && pkg.plans.some(plan => plan.active));
  const setupFees = sellable.flatMap(pkg => pkg.plans.filter(plan => plan.active && plan.billing === 'one_off' && plan.amount_pence).map(plan => ({ ...plan, package: pkg.name })));
  const extra = answers(query.answers);
  const closed = query.stage === 'payment_done' || query.stage === 'completed';

  const demoAction = (
    <details className="ob-action" open={query.stage === 'unread'}>
      <summary>Send demo link {query.demo_sent_at && <small>Sent {formatDate(query.demo_sent_at)}</small>}</summary>
      <form action={sendDemoEmail}>
        <input type="hidden" name="id" value={query.id} />
        <input type="hidden" name="back" value={back} />
        <div className="field">
          <label htmlFor="demo-product">Product demo</label>
          <select id="demo-product" name="product" defaultValue={query.product}>
            {products.map(item => (
              <option key={item.slug} value={item.slug}>{item.name}{settings.get(item.slug)?.demo_url ? '' : ' (no demo set up)'}</option>
            ))}
          </select>
          <p className="field-hint">Emails the demo address and its login to {query.email}. Set demos up in <Link href="/admin/products">Products</Link>.</p>
        </div>
        <button type="submit" className="button is-small">Send demo email <span className="arrow" aria-hidden="true">↗</span></button>
      </form>
    </details>
  );

  const meetingAction = (
    <details className="ob-action" open={query.stage === 'contacted'}>
      <summary>{query.meeting_at ? 'Change the meeting' : 'Book a meeting'} {query.meeting_at && <small>{formatDate(query.meeting_at)}</small>}</summary>
      <form action={bookMeeting}>
        <input type="hidden" name="id" value={query.id} />
        <div className="ob-form-row">
          <div className="field">
            <label htmlFor="meeting-date">Date</label>
            <input id="meeting-date" name="date" type="date" required defaultValue={londonDateInput(query.meeting_at)} />
          </div>
          <div className="field">
            <label htmlFor="meeting-time">Time (UK)</label>
            <input id="meeting-time" name="time" type="time" required step={300} defaultValue={query.meeting_at ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(query.meeting_at)) : '10:00'} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="meeting-notes">Notes <span className="optional">(optional)</span></label>
          <textarea id="meeting-notes" name="notes" maxLength={1000} placeholder="Video link, agenda, who’s joining…" defaultValue={query.meeting_notes ?? ''} />
        </div>
        <label className="ob-check"><input type="checkbox" name="notify" defaultChecked /> Email the details to {query.name.split(' ')[0]}</label>
        <button type="submit" className="button is-small">Save meeting <span className="arrow" aria-hidden="true">→</span></button>
      </form>
    </details>
  );

  const paymentAction = (
    <details className="ob-action" open={query.stage === 'meeting_booked' || query.stage === 'in_progress'}>
      <summary>Send payment link {query.payment_link_sent_at && <small>Sent {formatDate(query.payment_link_sent_at)}</small>}</summary>
      {sellable.length ? (
        <form action={sendPaymentLink}>
          <input type="hidden" name="id" value={query.id} />
          <div className="field">
            <label htmlFor="pay-plan">Package and plan</label>
            <select id="pay-plan" name="plan" required defaultValue={query.payment_plan_id ?? ''}>
              <option value="" disabled>Choose the agreed plan</option>
              <PlanOptions packages={sellable} />
            </select>
          </div>
          <div className="ob-form-row">
            <div className="field">
              <label htmlFor="pay-amount">Agreed amount (£) <span className="optional">(agreed-price plans)</span></label>
              <input id="pay-amount" name="amount" inputMode="decimal" placeholder="e.g. 249" maxLength={12} />
            </div>
            {setupFees.length > 0 && (
              <div className="field">
                <label htmlFor="pay-setup">Setup fee <span className="optional">(optional)</span></label>
                <select id="pay-setup" name="setup" defaultValue="">
                  <option value="">No setup fee</option>
                  {setupFees.map(plan => <option key={plan.id} value={plan.id}>{plan.package}: {plan.label} ({money(plan.amount_pence, plan.currency)})</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="pay-url">Payment link <span className="optional">({stripeConfigured() ? 'leave empty to create one in Stripe' : 'paste one: Stripe isn’t set up'})</span></label>
            <input id="pay-url" name="url" type="url" placeholder="https://" maxLength={500} />
          </div>
          <p className="field-hint">The setup fee must come from the same package and is charged with the first payment. {stripeConfigured() ? 'Stripe Checkout takes the payment; this query moves to Payment done by itself when it’s paid.' : ''}</p>
          <button type="submit" className="button is-small">Email the payment link <span className="arrow" aria-hidden="true">↗</span></button>
        </form>
      ) : (
        <div className="ob-action-body">
          <p className="ob-note">{product} has no packages with plans yet. Add them in <Link href={`/admin/products/${query.product}`}>Products → {product}</Link>.</p>
        </div>
      )}
    </details>
  );

  return (
    <>
      <p className="admin-back"><Link href="/admin/queries">← All queries</Link></p>
      <div className="admin-head">
        <div>
          <p className="mono">Query #{query.id} · <span className="product-badge">{product}</span> <StageBadge stage={query.stage} /></p>
          <h1>{query.company || query.name}</h1>
        </div>
        {query.client_id && <Link className="button" href={`/admin/clients/${query.client_id}`}>Open client <span className="arrow" aria-hidden="true">→</span></Link>}
      </div>

      <Flash done={done} error={error} />

      <ol className={`ob-track${query.stage === 'cancelled' ? ' is-cancelled' : ''}`} aria-label="Query progress">
        {track.map((stage, index) => (
          <li key={stage} className={index < current || query.stage === 'completed' ? 'is-done' : index === current ? 'is-current' : undefined} aria-current={index === current ? 'step' : undefined}>
            {stageLabel[stage]}
          </li>
        ))}
      </ol>

      <div className="ob-detail">
        <div className="ob-main">
          <section className="ob-card">
            <div className="ob-card-head"><h2>{query.topic || 'Signup'}</h2><span className="mono">{formatDate(query.created_at)}</span></div>
            <p className="ob-text">{query.message || 'No message added.'}</p>
            {extra && (typeof extra === 'string'
              ? <p className="ob-text" style={{ marginTop: 16 }}>{extra}</p>
              : <dl className="ob-facts" style={{ marginTop: 20 }}>{extra.map(([key, value]) => <div key={key}><dt>{key.replace(/_/g, ' ')}</dt><dd>{value}</dd></div>)}</dl>)}
          </section>

          {(query.meeting_at || query.payment_link_url || query.cancel_reason) && (
            <section className="ob-card">
              <h2>Progress</h2>
              <dl className="ob-facts">
                {query.meeting_at && <div><dt>Meeting</dt><dd>{meetingTime(query.meeting_at)}{query.meeting_notes && <small>{query.meeting_notes}</small>}</dd></div>}
                {query.payment_link_url && (
                  <div>
                    <dt>Payment link</dt>
                    <dd>
                      {money(query.payment_amount_pence)}{' '}
                      <a href={query.payment_link_url} target="_blank" rel="noopener noreferrer">Open link</a>
                      {query.payment_link_sent_at && <small>Sent {formatDate(query.payment_link_sent_at)}</small>}
                    </dd>
                  </div>
                )}
                {query.cancel_reason && <div><dt>Cancelled because</dt><dd>{query.cancel_reason}</dd></div>}
              </dl>
            </section>
          )}

          <section className="ob-card">
            <h2>Activity</h2>
            {activity.length ? (
              <ol className="ob-timeline">
                {activity.map(entry => (
                  <li key={entry.id}>
                    <strong>{describe(entry)}</strong>
                    <span>{entry.actor} · {formatDate(entry.created_at)}</span>
                  </li>
                ))}
                <li><strong>Signed up on {query.source_page || 'the website'}</strong><span>{formatDate(query.created_at)}</span></li>
              </ol>
            ) : (
              <ol className="ob-timeline"><li><strong>Signed up on {query.source_page || 'the website'}</strong><span>{formatDate(query.created_at)}</span></li></ol>
            )}
          </section>
        </div>

        <aside className="ob-side">
          <section className="ob-next">
            <p className="mono">Next step</p>
            <h2>{step.title}</h2>
            <p>{step.text}</p>
            <div className="ob-actions">
              {query.stage === 'cancelled' ? (
                <form action={moveQueryStage}>
                  <input type="hidden" name="id" value={query.id} />
                  <input type="hidden" name="stage" value="unread" />
                  <button type="submit" className="button is-small">Reopen query <span className="arrow" aria-hidden="true">→</span></button>
                </form>
              ) : closed ? (
                <div className="ob-buttons">
                  {query.client_id && <Link className="button is-small" href={`/admin/clients/${query.client_id}`}>Client page <span className="arrow" aria-hidden="true">→</span></Link>}
                  {query.stage === 'payment_done' && (
                    <form action={moveQueryStage}>
                      <input type="hidden" name="id" value={query.id} />
                      <input type="hidden" name="stage" value="completed" />
                      <button type="submit" className="admin-button is-small">Mark completed</button>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  {demoAction}
                  {meetingAction}
                  {query.stage !== 'in_progress' && (
                    <details className="ob-action">
                      <summary>Move to In progress</summary>
                      <form action={moveQueryStage}>
                        <input type="hidden" name="id" value={query.id} />
                        <input type="hidden" name="stage" value="in_progress" />
                        <p className="ob-note">Negotiation, development or data migration under way.</p>
                        <button type="submit" className="admin-button is-small">Move to In progress</button>
                      </form>
                    </details>
                  )}
                  {paymentAction}
                  <details className="ob-action">
                    <summary>Mark as paid</summary>
                    <form action={markPaid}>
                      <input type="hidden" name="id" value={query.id} />
                      <p className="ob-note">For a payment that came in outside the Stripe link. Creates the client, their product and invoice, and emails {query.email} an invite to the customer portal.</p>
                      <button type="submit" className="button is-small">Yes, it’s paid <span className="arrow" aria-hidden="true">✓</span></button>
                    </form>
                  </details>
                </>
              )}
            </div>
          </section>

          <section className="ob-card">
            <h2 className="mono">Contact</h2>
            <dl className="ob-facts is-stacked">
              <div><dt>Name</dt><dd>{query.name}</dd></div>
              <div><dt>Email</dt><dd><a href={`mailto:${query.email}?subject=${encodeURIComponent(`${product} (Squaberry)`)}`}>{query.email}</a></dd></div>
              {query.phone && <div><dt>Phone</dt><dd><a href={`tel:${query.phone.replace(/[^\d+]/g, '')}`}>{query.phone}</a></dd></div>}
              {query.company && <div><dt>Organisation</dt><dd>{query.company}</dd></div>}
              {query.referrer && <div><dt>Referred by</dt><dd>{query.referrer}</dd></div>}
              <div><dt>From</dt><dd>{query.source_page || 'Website'}</dd></div>
            </dl>
          </section>

          {!closed && query.stage !== 'cancelled' && (
            <details className="ob-action is-danger">
              <summary>Cancel this query</summary>
              <form action={cancelQueryAction}>
                <input type="hidden" name="id" value={query.id} />
                <div className="field">
                  <label htmlFor="cancel-reason">Reason</label>
                  <input id="cancel-reason" name="reason" maxLength={300} placeholder="e.g. Went with another provider" />
                </div>
                <button type="submit" className="admin-button is-small is-danger">Cancel query</button>
              </form>
            </details>
          )}
        </aside>
      </div>
    </>
  );
}
