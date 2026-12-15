import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ClientsScreen, { type ClientsSearch } from '../ClientsScreen';
import { requireAdmin } from '@/lib/auth';

export const metadata: Metadata = { title: 'Client' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<ClientsSearch> };

export default async function ClientPage({ params, searchParams }: Props) {
  await requireAdmin('clients');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return <ClientsScreen search={await searchParams} clientId={id} />;
}
