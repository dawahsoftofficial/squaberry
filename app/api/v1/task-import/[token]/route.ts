import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { apiReply } from '@/lib/api-v1';
import { API_BASE } from '@/lib/openapi';
import { importedTasks, importTasks, MAX_IMPORT, projectForImport, type ImportProject } from '@/lib/task-import';
import { importGuide } from '@/lib/task-import-guide';
import { linkBusy } from '@/lib/task-links';

// A project's import link (lib/task-import.ts). GET gives the instructions, POST adds or updates tasks.
// The secret is in the address, so it's server to server: no CORS headers.

type Context = { params: Promise<{ token: string }> };

const HOURLY = 300;
const MAX_BYTES = 900 * 1024;

async function withProject({ params }: Context, work: (project: ImportProject, token: string) => Promise<NextResponse>): Promise<NextResponse> {
  try {
    const { token } = await params;
    const project = await projectForImport(token);
    if (!project) return apiReply(404, { error: 'This import link doesn’t work any more. Ask the Squaberry team for a new one.' });
    if (linkBusy(`import:${project.id}`, HOURLY)) return apiReply(429, { error: 'Too many requests this hour. Try again later, and send more tasks in each request.' });
    return await work(project, token);
  } catch (error) {
    console.error('Task import failed:', error instanceof Error ? error.message : error);
    return apiReply(500, { error: 'Something went wrong here. Nothing is lost: send the same request again.' });
  }
}

export async function GET(request: Request, context: Context) {
  return withProject(context, async (project, token) => {
    const base = process.env.NODE_ENV === 'production' ? API_BASE : `${new URL(request.url).origin}/api/v1`;
    const guide = importGuide(project.name, `${base}/task-import/${token}`, await importedTasks(project.id));
    return new NextResponse(guide, { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  });
}

export async function POST(request: Request, context: Context) {
  return withProject(context, async project => {
    const tooBig = () => apiReply(413, { error: 'That request is too big. Send fewer tasks at a time.' });
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return tooBig();
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BYTES) return tooBig();
    let tasks: unknown;
    try {
      const body: unknown = JSON.parse(text);
      tasks = Array.isArray(body) ? body : (body as { tasks?: unknown } | null)?.tasks;
    } catch {
      return apiReply(400, { error: `That isn’t valid JSON. Send { "tasks": [ … ] } with 1 to ${MAX_IMPORT} tasks.` });
    }
    if (!Array.isArray(tasks) || !tasks.length || tasks.length > MAX_IMPORT) return apiReply(400, { error: `Send { "tasks": [ … ] } with 1 to ${MAX_IMPORT} tasks.` });
    const result = await importTasks(project, tasks);
    const saved = result.added + result.updated;
    if (saved) revalidatePath('/admin/tasks');
    return apiReply(saved ? 200 : 422, result);
  });
}
