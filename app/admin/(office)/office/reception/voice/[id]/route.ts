import { canOpen, getAdminAccess } from '@/lib/auth';
import { deskVoice } from '@/lib/reception';

// The receptionist reading an answer aloud. The last few are kept in memory for the people at the desk.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return new Response('Sign in again.', { status: 401 });
  const sound = deskVoice((await params).id);
  if (!sound) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(sound), { headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(sound.length), 'Cache-Control': 'private, no-store' } });
}
