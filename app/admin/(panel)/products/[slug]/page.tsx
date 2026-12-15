import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { addPlanAction, deletePackageAction, deletePlanAction, saveDemo, savePackageAction } from '../../../onboarding-actions';
import { price } from '../../money';
import { Flash } from '../../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import { getProductSettings, listPackages, type Package } from '@/lib/onboarding';
import { getProduct } from '@/lib/products';

export const metadata: Metadata = { title: 'Packages and plans' };

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ done?: string; error?: string }> };

const statusLabel: Record<Package['status'], string> = { active: 'On sale', quote: 'Price on request', hidden: 'Hidden' };

function PackageFields({ pkg, slug }: { pkg?: Package; slug: string }) {
  const key = pkg ? `p${pkg.id}` : 'new';
  return (
    <>
      <input type="hidden" name="product" value={slug} />
      {pkg && <input type="hidden" name="id" value={pkg.id} />}
      <div className="ob-form-row">
        <div className="field">
          <label htmlFor={`${key}-name`}>Package name</label>
          <input id={`${key}-name`} name="name" required maxLength={80} defaultValue={pkg?.name} placeholder="e.g. Starter" />
        </div>
        <div className="field">
          <label htmlFor={`${key}-status`}>Shown as</label>
          <select id={`${key}-status`} name="status" defaultValue={pkg?.status ?? 'active'}>
            <option value="active">On sale</option>
            <option value="quote">Price on request</option>
            <option value="hidden">Hidden</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${key}-description`}>Short description <span className="optional">(optional)</span></label>
        <input id={`${key}-description`} name="description" maxLength={300} defaultValue={pkg?.description ?? ''} placeholder="Who it’s for, in one line" />
      </div>
      <div className="field">
        <label htmlFor={`${key}-features`}>What’s included <span className="optional">(one per line)</span></label>
        <textarea id={`${key}-features`} name="features" maxLength={2000} defaultValue={pkg?.features ?? ''} />
      </div>
    </>
  );
}

export default async function ProductPackagesPage({ params, searchParams }: Props) {
  await requireAdmin('products');
  const product = getProduct((await params).slug);
  if (!product) notFound();
  const { done, error } = await searchParams;
  const [packages, settings] = await Promise.all([listPackages(product.slug), getProductSettings(product.slug)]);

  return (
    <>
      <p className="admin-back"><Link href="/admin/products">← All products</Link></p>
      <div className="admin-head">
        <div>
          <p className="mono">Packages &amp; plans</p>
          <h1>{product.name}</h1>
        </div>
        <Link className="admin-button" href={`/admin/products/${product.slug}/demo`}>Demo link</Link>
      </div>
      <Flash done={done} error={error} />

      <div className="ob-detail">
        <div className="ob-main">
          <section className="ob-card">
            <div className="ob-card-head">
              <h2>Packages</h2>
              <span className="mono">{packages.length} {packages.length === 1 ? 'package' : 'packages'}</span>
            </div>
            {packages.length ? (
              <div className="ob-packages">
                {packages.map(pkg => (
                  <article key={pkg.id} className="ob-package">
                    <div className="ob-package-head">
                      <h3>{pkg.name}</h3>
                      <span className={`state-badge is-${pkg.status}`}>{statusLabel[pkg.status]}</span>
                    </div>
                    {pkg.description && <p>{pkg.description}</p>}
                    {pkg.features && <ul className="ob-features">{pkg.features.split('\n').map(line => line.trim()).filter(Boolean).map(line => <li key={line}>{line}</li>)}</ul>}
                    {pkg.plans.length ? (
                      <ul className="ob-plans" aria-label={`${pkg.name} plans`}>
                        {pkg.plans.map(plan => (
                          <li key={plan.id}>
                            <strong>{plan.label}</strong>
                            <span className="ob-plan-price">{price(plan.amount_pence, plan.billing, plan.currency)}</span>
                            <form action={deletePlanAction}>
                              <input type="hidden" name="product" value={product.slug} />
                              <input type="hidden" name="id" value={plan.id} />
                              <button type="submit" className="ob-link is-danger" aria-label={`Remove the ${plan.label} plan`}>Remove</button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="ob-note" style={{ marginTop: 12 }}>No plans yet. Add a monthly, yearly or one-off price below.</p>}
                    <p className="ob-note" style={{ marginTop: 10 }}>{pkg.clients} {pkg.clients === 1 ? 'client is' : 'clients are'} on this package.</p>

                    <details className="ob-action">
                      <summary>Add a plan</summary>
                      <form action={addPlanAction}>
                        <input type="hidden" name="product" value={product.slug} />
                        <input type="hidden" name="package" value={pkg.id} />
                        <div className="ob-form-row">
                          <div className="field">
                            <label htmlFor={`plan-${pkg.id}-label`}>Name</label>
                            <input id={`plan-${pkg.id}-label`} name="label" required maxLength={60} placeholder="e.g. Monthly" />
                          </div>
                          <div className="field">
                            <label htmlFor={`plan-${pkg.id}-billing`}>Billed</label>
                            <select id={`plan-${pkg.id}-billing`} name="billing" defaultValue="month">
                              <option value="month">Every month</option>
                              <option value="year">Every year</option>
                              <option value="one_off">Once (setup or one-off)</option>
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor={`plan-${pkg.id}-amount`}>Price (£)</label>
                            <input id={`plan-${pkg.id}-amount`} name="amount" inputMode="decimal" maxLength={12} placeholder="Empty = agreed price" />
                          </div>
                        </div>
                        <button type="submit" className="button is-small">Add plan <span className="arrow" aria-hidden="true">+</span></button>
                      </form>
                    </details>
                    <details className="ob-action">
                      <summary>Edit package</summary>
                      <form action={savePackageAction}>
                        <PackageFields pkg={pkg} slug={product.slug} />
                        <div className="ob-buttons">
                          <button type="submit" className="button is-small">Save package <span className="arrow" aria-hidden="true">✓</span></button>
                        </div>
                      </form>
                      <form action={deletePackageAction} style={{ paddingTop: 0 }}>
                        <input type="hidden" name="product" value={product.slug} />
                        <input type="hidden" name="id" value={pkg.id} />
                        <p className="ob-note">Deleting removes the package and its plans. Clients already on it keep their plan.</p>
                        <button type="submit" className="admin-button is-small is-danger" style={{ width: 'auto' }}>Delete package</button>
                      </form>
                    </details>
                  </article>
                ))}
              </div>
            ) : <p className="ob-note">No packages yet. Add the first one, then give it plans.</p>}
          </section>
        </div>

        <aside className="ob-side">
          <section className="ob-card">
            <h2>New package</h2>
            <form action={savePackageAction} className="ob-form">
              <PackageFields slug={product.slug} />
              <button type="submit" className="button">Add package <span className="arrow" aria-hidden="true">+</span></button>
            </form>
          </section>

          <section className="ob-card" id="demo">
            <h2>Demo login</h2>
            <form action={saveDemo} className="ob-form">
              <input type="hidden" name="product" value={product.slug} />
              <div className="field">
                <label htmlFor="demo_url">Demo address</label>
                <input id="demo_url" name="demo_url" type="url" maxLength={500} placeholder="https://demo…" defaultValue={settings?.demo_url ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="demo_email">Demo email or username</label>
                <input id="demo_email" name="demo_email" maxLength={160} defaultValue={settings?.demo_email ?? ''} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="demo_password">Demo password</label>
                <input id="demo_password" name="demo_password" type="password" maxLength={200} autoComplete="new-password" placeholder={settings?.demo_password_enc ? 'Saved. Leave empty to keep it' : ''} aria-describedby="demo-hint" />
                <p className="field-hint" id="demo-hint">Stored encrypted. It goes out in demo emails from Queries, so only use a shared demo account with sample data.</p>
              </div>
              <button type="submit" className="button">Save demo <span className="arrow" aria-hidden="true">✓</span></button>
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}
