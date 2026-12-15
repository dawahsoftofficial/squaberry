import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import CopyButton from '../../CopyButton';
import { requireAdmin } from '@/lib/auth';
import { getProductSettings } from '@/lib/onboarding';
import { getProduct } from '@/lib/products';
import { open } from '@/lib/secret-box';

export const metadata: Metadata = { title: 'Demo login' };

type Props = { params: Promise<{ slug: string }> };

/** The product's demo sign-in, prefilled, so the team can open it (or show a prospect) in one click. */
export default async function DemoPage({ params }: Props) {
  await requireAdmin('products');
  const product = getProduct((await params).slug);
  if (!product) notFound();
  const settings = await getProductSettings(product.slug).catch(() => null);
  const password = open(settings?.demo_password_enc);

  return (
    <>
      <p className="admin-back"><Link href="/admin/products">← All products</Link></p>
      <div className="ob-demo">
        <div className="ob-demo-card">
          <p className="mono">Demo login</p>
          <h1>{product.name}</h1>
          {settings?.demo_url ? (
            <>
              <p>The shared demo account, with sample data. Copy the login, then open the demo.</p>
              <div className="ob-form">
                <div className="field ob-copy-field">
                  <label htmlFor="demo-url">Demo address</label>
                  <input id="demo-url" readOnly value={settings.demo_url} />
                  <CopyButton value={settings.demo_url} label="demo address" />
                </div>
                {settings.demo_email && (
                  <div className="field ob-copy-field">
                    <label htmlFor="demo-email">Email</label>
                    <input id="demo-email" readOnly value={settings.demo_email} />
                    <CopyButton value={settings.demo_email} label="email" />
                  </div>
                )}
                {password && (
                  <div className="field ob-copy-field">
                    <label htmlFor="demo-password">Password</label>
                    <input id="demo-password" readOnly value={password} />
                    <CopyButton value={password} label="password" />
                  </div>
                )}
                <a className="button" href={settings.demo_url} target="_blank" rel="noopener noreferrer">Open the demo <span className="arrow" aria-hidden="true">↗</span></a>
                <Link className="ob-link" href={`/admin/products/${product.slug}#demo`}>Change the demo login</Link>
              </div>
            </>
          ) : (
            <>
              <p>No demo is set up for {product.name} yet. Add its address and login so the team can send it from Queries.</p>
              <Link className="button" href={`/admin/products/${product.slug}#demo`}>Set up the demo <span className="arrow" aria-hidden="true">→</span></Link>
            </>
          )}
        </div>
      </div>
    </>
  );
}
