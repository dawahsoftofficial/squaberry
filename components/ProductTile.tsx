import Link from 'next/link';
import Icon from './Icon';
import { productHref, type Product } from '@/lib/products';

/**
 * Text-only product card for the /products overview (four across): the product's icon on a wash of its
 * accent colour, category, name, headline and the arrow tile. Product pages' "More products" keep the
 * framed ProductCard with its cover.
 */
export default function ProductTile({ product }: { product: Product }) {
  return (
    <li className="product-tile tilt-in" style={{ ['--accent' as string]: product.accent }}>
      <Link href={productHref(product)} aria-label={`${product.name}: ${product.headline}. Learn more`}>
        <span className="product-tile-icon"><Icon name={product.icon} size={56} /></span>
        <span className="product-tile-body">
          <span className="product-tile-category">{product.category}</span>
          <h3>{product.name}</h3>
          <span className="product-tile-headline">{product.headline}</span>
        </span>
        <span className="product-tile-foot">
          <span className="product-tile-more">{product.liveExample ? `Live at ${product.liveExample.label}` : 'See how it works'}</span>
          <span className="project-go" aria-hidden="true"><Icon name="arrow-up-right" size={20} /></span>
        </span>
      </Link>
    </li>
  );
}
