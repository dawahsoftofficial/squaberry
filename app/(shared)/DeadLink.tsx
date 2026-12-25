import Link from 'next/link';
import Logo from '@/components/Logo';

/** Shown for links that are private, replaced or mistyped, without saying which. */
export default function DeadLink({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="sh-dead">
      <Logo local className="sh-logo" />
      <h1>This link isn’t open.</h1>
      <p>{children}</p>
      <p><Link className="tk-text-link" href="/admin/tasks">On the Squaberry team? Sign in</Link></p>
    </main>
  );
}
