import { servePresentationFile } from '@/lib/presentation-files';

export async function GET(_request: Request, ctx: RouteContext<'/admin/presentations/[slug]/[...asset]'>) {
  const { slug, asset } = await ctx.params;
  return servePresentationFile(slug, asset);
}
