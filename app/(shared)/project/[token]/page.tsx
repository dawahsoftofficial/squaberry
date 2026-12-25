import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import SharedProject from './SharedProject';
import { sharedBoard } from '@/lib/task-share';

// A client's view of one project, opened from its link. The team sets it to private, view or edit from the
// Share button on the board (/admin/tasks).

const load = cache(sharedBoard);
type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const board = await load((await params).token);
  const title = board ? `${board.name}: project progress` : 'This link isn’t open';
  return { title, description: 'What’s done, what’s in progress and what’s next.', openGraph: { title, description: 'What’s done, what’s in progress and what’s next.' } };
}

export default async function SharedProjectPage({ params }: Props) {
  const { token } = await params;
  const board = await load(token);
  if (!board) notFound();
  return <SharedProject token={token} board={board} />;
}
