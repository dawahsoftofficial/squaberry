import 'server-only';
import path from 'node:path';
import { canViewPresentations, PRESENTATIONS_PATH } from '@/lib/auth';
import { getPresentationFile } from '@/lib/data';
import { getPresentation } from '@/lib/presentations';

// Serves a presentation's files once the visitor may view presentations. The files live in the
// presentation_files table (uploaded by `npm run presentations:upload`), because the repository is
// public and the decks must not be in it. Only known slugs and these file types are served.

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
};

const privateHeaders = { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'same-origin' };

// The decks use relative paths (img/…, fonts/…). They are served at /admin/presentations/<slug>
// (no trailing slash), so point those paths at the deck's own folder.
function rewriteRelativeUrls(html: string, base: string): string {
  return html
    .replace(/\b(src|href)="(?!https?:|mailto:|tel:|data:|#|\/)([^"]+)"/g, `$1="${base}/$2"`)
    .replace(/url\("(?!https?:|data:|#|\/)([^"]+)"\)/g, `url("${base}/$1")`);
}

export async function servePresentationFile(slug: string, parts: string[]): Promise<Response> {
  if (!(await canViewPresentations())) {
    if (parts.length > 0) return new Response('Not found', { status: 404 });
    // A relative Location, so the redirect stays on the public host behind the proxy.
    const next = encodeURIComponent(`${PRESENTATIONS_PATH}/${slug}`);
    return new Response(null, { status: 303, headers: { Location: `/admin/login?next=${next}` } });
  }
  if (!getPresentation(slug)) return new Response('Not found', { status: 404 });

  const file = parts.length ? parts.join('/') : 'index.html';
  const type = types[path.extname(file).toLowerCase()];
  if (!type || parts.some(part => !part || part.startsWith('.') || part.includes('\\'))) {
    return new Response('Not found', { status: 404 });
  }

  try {
    if (parts.length === 0) {
      const content = await getPresentationFile(slug, file);
      if (!content) return new Response('Not found', { status: 404 });
      const html = rewriteRelativeUrls(content.toString('utf8'), `${PRESENTATIONS_PATH}/${slug}`);
      return new Response(html, { headers: { ...privateHeaders, 'Content-Type': type, 'Cache-Control': 'private, no-store' } });
    }
    const body = await getPresentationFile(slug, file);
    if (!body) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(body), {
      headers: { ...privateHeaders, 'Content-Type': type, 'Cache-Control': 'private, max-age=3600' },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
