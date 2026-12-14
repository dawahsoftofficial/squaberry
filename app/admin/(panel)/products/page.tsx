import type { Metadata } from 'next';
import Link from 'next/link';
import { DbError } from '../onboarding-ui';
import { requireAdmin } from '@/lib/auth';
import { countClients, listPackages, listProductSettings, type Package, type ProductSettings } from '@/lib/onboarding';
import { products } from '@/lib/products';

export const metadata: Metadata = { title: 'Products' };

export default async function ProductsPage() {
  await requireAdmin();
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

      <div className="ob-products">
        {products.map(product => {
          const own = packages.filter(pkg => pkg.product_slug === product.slug);
          const demo = settings.get(product.slug);
          return (
            <article key={product.slug} className="ob-product" style={{ '--accent': product.accent } as React.CSSProperties}>
              <div>
                <div className="ob-product-top">
                  <h2>{product.name}</h2>
                  <span className="ob-product-dot" aria-hidden="true" />
                </div>
                <p className="ob-note" style={{ marginTop: 8 }}>
                  {demo?.demo_url ? <>Demo ready{demo.demo_email ? ` · ${demo.demo_email}` : ''}</> : 'No demo set up yet'}
                </p>
              </div>
              <dl className="ob-facts">
                <div><dt>Packages</dt><dd>{own.length}</dd></div>
                <div><dt>Plans</dt><dd>{own.reduce((sum, pkg) => sum + pkg.plans.length, 0)}</dd></div>
                <div><dt>Clients</dt><dd>{clients.get(product.slug) ?? 0}</dd></div>
              </dl>
              <div className="ob-buttons">
                <Link className="button" href={`/admin/products/${product.slug}`}>View packages &amp; plans <span className="arrow" aria-hidden="true">→</span></Link>
                <Link className="admin-button" href={`/admin/products/${product.slug}/demo`}>Demo link</Link>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
