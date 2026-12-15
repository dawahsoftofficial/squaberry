import type { Metadata } from 'next';
import ClientsScreen, { type ClientsSearch } from './ClientsScreen';
import { requireAdmin } from '@/lib/auth';

export const metadata: Metadata = { title: 'Clients' };

type Props = { searchParams: Promise<ClientsSearch> };

export default async function ClientsPage({ searchParams }: Props) {
  await requireAdmin('clients');
  return <ClientsScreen search={await searchParams} />;
}
