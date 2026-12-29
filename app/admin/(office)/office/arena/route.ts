import { arenaState, resetArenaScores, saveArenaLook, shareArena, stopArenaShare, undoArenaReset } from '@/lib/arena';
import { canOpen, getAdminAccess, hasFullAccess } from '@/lib/auth';

// What Office Arena keeps for the team: your look, the all-time scores and the link for guests. Everything
// answers with the new state. Only the site admin and Administrators can reset the scores.

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function answer(work?: (access: NonNullable<Awaited<ReturnType<typeof getAdminAccess>>>) => Promise<string | null | void>): Promise<Response> {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'tasks')) return reply({ error: 'Sign in again.' }, 401);
  try {
    const problem = await work?.(access);
    return problem ? reply({ error: problem }, 400) : reply(await arenaState(access));
  } catch (error) {
    console.error('Office Arena could not be saved:', error instanceof Error ? error.message : error);
    return reply({ error: 'That couldn’t be saved. Try again in a moment.' }, 503);
  }
}

export const GET = () => answer();

export async function POST(request: Request): Promise<Response> {
  if ((request.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') return reply({ error: 'Not allowed.' }, 403);
  const body = (await request.json().catch(() => null)) as { act?: unknown; look?: unknown; password?: unknown } | null;
  return answer(async access => {
    if (body?.act === 'look') return saveArenaLook(access, body.look);
    if (body?.act === 'share') return shareArena(body.password);
    if (body?.act === 'unshare') return stopArenaShare();
    if (body?.act !== 'reset' && body?.act !== 'undo') return 'Not something this page can do.';
    if (!hasFullAccess(access)) return 'Only an administrator can reset the scores.';
    return body.act === 'reset' ? resetArenaScores() : undoArenaReset();
  });
}
