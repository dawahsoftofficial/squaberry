import type { Metadata } from 'next';
import '../admin/(office)/office.css';
import './play.css';

// Office Arena for guests (/play/<token>): full screen, without the site's header and footer.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
