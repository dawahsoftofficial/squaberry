import Link from 'next/link';

export default function ApiTabs({ current }: { current: 'keys' | 'docs' }) {
  return (
    <nav className="kind-tabs ak-tabs" aria-label="API">
      <Link href="/admin/api-keys" aria-current={current === 'keys' ? 'page' : undefined}>Keys</Link>
      <Link href="/admin/api-keys/docs" aria-current={current === 'docs' ? 'page' : undefined}>Documentation</Link>
    </nav>
  );
}
