import { canOpen, getAdminAccess } from '@/lib/auth';
import { getDriveFile, viewerFor } from '@/lib/drive';
import { joinName } from '@/lib/drive-rules';
import { signedObjectUrl } from '@/lib/spaces';
import { isImageType } from '@/lib/task-files';

// GET /admin/drive/files/<ref>: checks access (locked folders included), then redirects to a signed
// Spaces link that works for five minutes, under the file's drive name. ?download=1 always downloads.

export async function GET(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const access = await getAdminAccess();
  if (!access || !canOpen(access, 'drive')) return Response.redirect(new URL('/admin/login?next=/admin/drive', request.url), 303);
  const file = await getDriveFile((await params).ref, viewerFor(access));
  if (!file) return new Response('Not found', { status: 404 });
  const download = new URL(request.url).searchParams.has('download');
  const inline = !download && (isImageType(file.mime) || file.mime === 'application/pdf');
  const url = signedObjectUrl(file.key, { fileName: joinName(file.name), contentType: file.mime, inline });
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
}
