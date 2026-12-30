import { apiReply, withApp } from '@/lib/api-v1';
import { deleteAccount } from '@/lib/product-accounts';

export const dynamic = 'force-dynamic';

/** Removes an account that no longer exists in the product, with its people and invoices. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApp(request, async app => apiReply(200, { deleted: await deleteAccount(app.slug, id) }));
}
