import { canOpen, getAdminAccess } from '@/lib/auth';
import { signedObjectUrl } from '@/lib/spaces';
import { isImageType } from '@/lib/task-files';
import { getTaskAttachment } from '@/lib/tasks';

// GET /admin/tasks/files/<id>: checks access, then redirects to a signed Spaces link that works for
// five minutes. Images and PDFs open in the browser; other files download. ?download=1 always downloads.

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (!canOpen(access, 'tasks')) return Response.redirect(new URL('/admin/login?next=/admin/tasks', request.url), 303);
  const id = Number((await params).id);
  const file = Number.isInteger(id) && id > 0 ? await getTaskAttachment(id) : null;
  if (!file) return new Response('Not found', { status: 404 });
  const download = new URL(request.url).searchParams.has('download');
  const inline = !download && (isImageType(file.mime) || file.mime === 'application/pdf');
  const url = signedObjectUrl(file.object_key, { fileName: file.name, contentType: file.mime, inline });
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
}
