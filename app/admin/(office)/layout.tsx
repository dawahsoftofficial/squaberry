import type { Metadata } from 'next';
import './office.css';

export const metadata: Metadata = {
  title: { default: 'Office', template: '%s — Squaberry admin' },
  robots: { index: false, follow: false },
};

// The office fills the window, so it has no admin sidebar or top bar. Its page checks access itself.
export default function OfficeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
