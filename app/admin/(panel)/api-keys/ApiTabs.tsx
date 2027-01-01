import Link from 'next/link';

export default function ApiTabs({ current }: { current: 'keys' | 'tasks' | 'docs' }) {
  return (
    <nav className="kind-tabs ak-tabs" aria-label="API">
      <Link href="/admin/api-keys" aria-current={current === 'keys' ? 'page' : undefined}>Keys</Link>
      <Link href="/admin/api-keys/tasks" aria-current={current === 'tasks' ? 'page' : undefined}>Task import</Link>
      <Link href="/admin/api-keys/docs" aria-current={current === 'docs' ? 'page' : undefined}>Documentation</Link>
    </nav>
  );
}
