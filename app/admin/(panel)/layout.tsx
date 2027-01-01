import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import '../admin-base.css';
import '../admin.css';
import '../onboarding.css';
import '../tasks.css';
import '../dashboard.css';
import '../drive.css';
import '../accounts.css';
import '../reports.css';
import { AdminHeader, AdminSidebar } from './AdminNavigation';
import TaskNudge from './TaskNudge';
import { ADMIN_NAV_COOKIE } from '@/lib/admin-prefs';
import { actorName, getAdminAccess, openSections } from '@/lib/auth';
import { countEnquiries } from '@/lib/data';
import { listApps } from '@/lib/app-registry';
import { countClients } from '@/lib/onboarding';
import { countProductAccounts } from '@/lib/product-accounts';
import { products } from '@/lib/products';
import { PRESENTATIONS_PATH } from '@/lib/auth';
import { teamRoleLabels } from '@/lib/team-roles';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s — Squaberry admin' },
  robots: { index: false, follow: false },
};

// Lets in anyone who can open at least one panel section; each page still checks its own section.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const access = await getAdminAccess();
  if (!access) redirect('/admin/login');
  const sections = openSections(access);
  if (!sections.some(section => section !== 'presentations')) redirect(PRESENTATIONS_PATH);

  const [counts, clients, accounts, connected, name] = await Promise.all([
    sections.includes('enquiries') ? countEnquiries().catch(() => null) : null,
    sections.includes('clients') ? countClients().catch(() => null) : null,
    sections.includes('clients') ? countProductAccounts().catch(() => null) : null,
    sections.includes('clients') ? listApps() : [],
    actorName(access),
  ]);
  const clientProducts = products.map(product => ({ slug: product.slug, name: product.name, count: clients?.byProduct.get(product.slug) ?? 0 }));
  const apps = connected.map(app => ({ slug: app.slug, name: app.name, count: accounts?.get(app.slug) ?? 0 }));
  const who = access.kind === 'admin' ? 'Admin' : teamRoleLabels[access.role];
  const collapsed = (await cookies()).get(ADMIN_NAV_COOKIE)?.value === 'collapsed';
  return (
    <div className={`admin${collapsed ? ' is-nav-collapsed' : ''}`}>
      <AdminHeader newEnquiries={counts?.new ?? null} notifications={sections.includes('enquiries')} name={name} who={who} />
      <AdminSidebar clientProducts={clientProducts} apps={apps} sections={sections} collapsed={collapsed} />
      <main id="main" className="admin-main">{children}</main>
      {sections.includes('tasks') && <TaskNudge me={name} />}
    </div>
  );
}
