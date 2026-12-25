import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SpeakTask from './SpeakTask';
import { speakLinkOwner } from '@/lib/task-links';
import { transcribeReady, vocabulary } from '@/lib/task-voice';

// "Speak a task": a team member's own link, made to be tapped from WhatsApp. No sign-in; it can only add
// tasks (and correct the ones it has just added). Links are made on the Tasks page.

const description = 'Tap the microphone and say what needs doing.';
export const metadata: Metadata = { title: 'Speak a task', description, openGraph: { title: 'Speak a task', description } };

type Props = { params: Promise<{ token: string }> };

export default async function SpeakPage({ params }: Props) {
  const { token } = await params;
  const owner = await speakLinkOwner(token);
  if (!owner) notFound();
  const { projects, people } = await vocabulary();
  return <SpeakTask token={token} owner={owner} projects={projects.map(({ id, name, is_inbox }) => ({ id, name, inbox: Boolean(is_inbox) }))} people={people} voiceReady={transcribeReady()} />;
}
