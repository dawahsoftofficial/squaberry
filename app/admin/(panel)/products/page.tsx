import type { Metadata } from 'next';
import Link from 'next/link';
import { clearProductAction } from '../../onboarding-actions';
import AdminIcon from '../AdminIcon';
import { DbError, Flash } from '../onboarding-ui';
import Icon from '@/components/Icon';
import { requireAdmin } from '@/lib/auth';
import { countClients, listPackages, listProductSettings, type Package, type ProductSettings } from '@/lib/onboarding';
import { products } from '@/lib/products';

export const metadata: Metadata = { title: 'Products' };

type Props = { searchParams: Promise<{ done?: string; error?: string }> };

export default async function ProductsPage({ searchParams }: Props) {
  await requireAdmin('products');
  const flash = await searchParams;
  let packages: Package[] = [];
  let settings = new Map<string, ProductSettings>();
  let clients = new Map<string, number>();
  let failed = false;
  try {
    const [allPackages, allSettings, counts] = await Promise.all([listPackages(null), listProductSettings(), countClients()]);
    packages = allPackages;
    settings = allSettings;
    clients = counts.byProduct;
  } catch (error) {
    failed = true;
    console.error('Products could not be loaded:', error instanceof Error ? error.message : error);
  }

  return (
    <>
      <div className="admin-head">
        <div>
          <p className="mono">Packages, plans and demos</p>
          <h1>Products</h1>
        </div>
      </div>
      {failed && <DbError />}
      <Flash done={flash.done} error={flash.error} />

      <div className="ob-table-card ob-products-card">
        <table className="ob-table ob-products-table">
          <thead>
            <tr><th>Product</th><th>Packages</th><th>Clients</th><th>Demo</th><th><span className="visually-hidden">Actions</span></th></tr>
          </thead>
          <tbody>
            {products.map(product => {
              const own = packages.filter(pkg => pkg.product_slug === product.slug);
              const plans = own.reduce((sum, pkg) => sum + pkg.plans.length, 0);
              const demo = settings.get(product.slug);
              const hasDemo = Boolean(demo?.demo_url);
              return (
                <tr key={product.slug} style={{ '--accent': product.accent } as React.CSSProperties}>
                  <td className="is-wide">
                    <div className="ob-product-name">
                      <Icon name={product.icon} size={30} className="ob-product-icon" />
                      <span>
                        <Link className="ob-row-link" href={`/admin/products/${product.slug}`}>{product.name}</Link>
                        <small>{product.category}</small>
                      </span>
                    </div>
                  </td>
                  <td data-label="Packages" className="is-num">{own.length}<small>{plans} {plans === 1 ? 'plan' : 'plans'}</small></td>
                  <td data-label="Clients" className="is-num">{clients.get(product.slug) ?? 0}</td>
                  <td data-label="Demo">
                    {hasDemo
                      ? <span className="state-badge is-live" title={demo?.demo_email ?? undefined}>Set</span>
                      : <span className="state-badge is-soon">Missing</span>}
                  </td>
                  <td className="is-wide ob-product-actions-cell">
                    <div className="ob-product-actions">
                    <Link className="button is-small" href={`/admin/products/${product.slug}`}>View packages &amp; plans</Link>
                    {hasDemo
                      ? <Link className="admin-button is-small" href={`/admin/products/${product.slug}/demo`}>Demo link <span aria-hidden="true">↗</span></Link>
                      : <span className="admin-button is-small is-disabled" aria-disabled="true" title="Add the demo in the product’s settings first">Demo link <span aria-hidden="true">↗</span></span>}
                      <details className="ob-row-menu">
                        <summary className="ob-icon-button" aria-label={`Clear ${product.name}’s packages, plans and demo`} title="Clear packages, plans and demo"><AdminIcon name="trash" /></summary>
                        <form action={clearProductAction} className="ob-row-pop">
                          <input type="hidden" name="product" value={product.slug} />
                          <p><b>Clear {product.name}?</b> Deletes its {own.length} {own.length === 1 ? 'package' : 'packages'}, {plans} {plans === 1 ? 'plan' : 'plans'} and demo login. The product stays on the website, and clients keep what they bought.</p>
                          <label className="ob-check"><input type="checkbox" name="confirm" value="yes" required /> Yes, clear it</label>
                          <button type="submit" className="admin-button is-small is-danger">Clear setup</button>
                        </form>
                      </details>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
