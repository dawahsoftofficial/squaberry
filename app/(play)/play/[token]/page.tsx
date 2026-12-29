import type { Metadata } from 'next';
import Guest from './Guest';
import { arenaShare } from '@/lib/arena';

// Office Arena for people outside the team, from the link someone made with Invite a guest. They need the password too.

const description = 'Join the match in your browser. You’ll need the password.';
export const metadata: Metadata = { title: 'Office Arena', description, openGraph: { title: 'You’re invited to Office Arena', description } };

export default async function PlayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, share = await arenaShare().catch(() => null);
  const live = process.env.NODE_ENV === 'production' ? '/admin/office/live' : `ws://127.0.0.1:${process.env.OFFICE_PORT || 4092}`;
  return <Guest token={token} live={live} open={share?.token === token} />;
}
