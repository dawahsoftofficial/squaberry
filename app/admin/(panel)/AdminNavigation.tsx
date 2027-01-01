'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useEffect, useId, useRef, useState } from 'react';
import { logout } from '../actions';
import AdminIcon from './AdminIcon';
import Logo from '@/components/Logo';
import { ADMIN_NAV_COOKIE } from '@/lib/admin-prefs';
import type { AdminSection } from '@/lib/team-roles';

const sections = [
  { key: 'dashboard', href: '/admin', label: 'Dashboard', icon: 'dashboard' },
  { key: 'enquiries', href: '/admin/enquiries', label: 'Enquiries', icon: 'inbox' },
  { key: 'queries', href: '/admin/queries', label: 'Queries', icon: 'queries' },
  { key: 'products', href: '/admin/products', label: 'Products', icon: 'products' },
  { key: 'clients', href: '/admin/clients', label: 'Clients', icon: 'clients' },
  { key: 'tasks', href: '/admin/tasks', label: 'Tasks', icon: 'tasks' },
  { key: 'reports', href: '/admin/reports', label: 'Reports', icon: 'report' },
  { key: 'drive', href: '/admin/drive', label: 'Drive', icon: 'drive' },
  { key: 'portfolio', href: '/admin/portfolio', label: 'Portfolio', icon: 'portfolio' },
  { key: 'users', href: '/admin/users', label: 'Users', icon: 'users' },
  { key: 'api_keys', href: '/admin/api-keys', label: 'API keys', icon: 'key' },
] as const satisfies readonly { key: AdminSection; href: string; label: string; icon: string }[];

const profile = { key: 'profile', href: '/admin/profile', label: 'Your profile' } as const; // opened from the account menu

function useAdminSection() {
  const pathname = usePathname();
  if (pathname === profile.href) return profile;
  return sections.find(item => item.href !== '/admin' && pathname.startsWith(item.href)) ?? sections[0];
}

export type ClientProductCount = { slug: string; name: string; count: number };

// Under Clients: one link per product with its client count (the mock-up's “Clients ▾” submenu), then our own
// products, whose customers arrive through the API.
function ClientSubnav({ items, apps, current }: { items: ClientProductCount[]; apps: ClientProductCount[]; current: string | null }) {
  const pathname = usePathname();
  return (
    <div className="admin-subnav" role="group" aria-label="Clients by product">
      {items.map(item => (
        <Link key={item.slug} href={`/admin/clients?product=${item.slug}`} aria-current={current === item.slug ? 'page' : undefined}>
          <span>{item.name}</span>
          <b>{item.count}</b>
        </Link>
      ))}
      {apps.map(app => (
        <Link key={app.slug} href={`/admin/clients/apps/${app.slug}`} aria-current={pathname.startsWith(`/admin/clients/apps/${app.slug}`) ? 'page' : undefined}>
          <span>{app.name}</span>
          <b>{app.count}</b>
        </Link>
      ))}
    </div>
  );
}

function CurrentClientSubnav({ items, apps }: { items: ClientProductCount[]; apps: ClientProductCount[] }) {
  return <ClientSubnav items={items} apps={apps} current={useSearchParams().get('product')} />;
}

// Only the sections the signed-in role can open are listed (lib/team-roles.ts).
export function AdminSidebar({ clientProducts, apps, sections: open, collapsed: startCollapsed }: { clientProducts: ClientProductCount[]; apps: ClientProductCount[]; sections: AdminSection[]; collapsed: boolean }) {
  const section = useAdminSection();
  const [collapsed, setCollapsed] = useState(startCollapsed);

  // Collapse to an icon rail. The choice is kept in a cookie (path /admin) so the server renders the
  // next page already collapsed, without a jump.
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.querySelector('.admin')?.classList.toggle('is-nav-collapsed', next);
    document.cookie = `${ADMIN_NAV_COOKIE}=${next ? 'collapsed' : 'open'}; path=/admin; max-age=31536000; samesite=lax`;
  }
  const navRef = useRef<HTMLElement>(null);

  // Below 820px the navigation is one row that scrolls sideways: keep the current section in view.
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current=page]');
    if (!nav || !current || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  }, [section]);

  return (
    <aside className="admin-sidebar">
      <div className="admin-sidebar-top">
        <Link href="/admin" className="admin-brand" aria-label="Squaberry admin home">
          <Logo local alt="" className="admin-brand-full" />
          <Logo variant="mark" local alt="" className="admin-brand-mark" />
        </Link>
        <button
          type="button"
          className="admin-collapse"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
          title={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
        >
          <AdminIcon name={collapsed ? 'panelOpen' : 'panelClose'} />
        </button>
      </div>
      <nav className="admin-nav" aria-label="Admin navigation" ref={navRef}>
        {sections.filter(item => open.includes(item.key)).map(item => (
          <Fragment key={item.href}>
            <Link href={item.href} aria-current={section === item ? 'page' : undefined} title={collapsed ? item.label : undefined}>
              <AdminIcon name={item.icon} />
              <span className="admin-nav-label">{item.label}</span>
            </Link>
            {item.href === '/admin/clients' && section === item && clientProducts.length > 0 && (
              <Suspense fallback={<ClientSubnav items={clientProducts} apps={apps} current={null} />}>
                <CurrentClientSubnav items={clientProducts} apps={apps} />
              </Suspense>
            )}
          </Fragment>
        ))}
        {open.includes('tasks') && (
          <a href="/admin/office" title={collapsed ? 'Office' : undefined}>
            <AdminIcon name="office" />
            <span className="admin-nav-label">Office</span>
          </a>
        )}
        {open.includes('presentations') && (
          <a href="/admin/presentations" title={collapsed ? 'Presentations' : undefined}>
            <AdminIcon name="presentation" />
            <span className="admin-nav-label">Presentations</span>
          </a>
        )}
      </nav>
      <a className="admin-view-site" href="/" target="_blank" rel="noopener noreferrer" aria-label="View site (opens in a new tab)" title={collapsed ? 'View site' : undefined}>
        <span>View site</span>
        <AdminIcon name="external" />
      </a>
    </aside>
  );
}

type Panel = 'notifications' | 'account';

/** The bell only counts enquiries, so roles that can't open them don't get one (`notifications`). */
export function AdminHeader({ newEnquiries, notifications, name, who }: { newEnquiries: number | null; notifications: boolean; name: string; who: string }) {
  const section = useAdminSection();
  const [open, setOpen] = useState<Panel | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLButtonElement>(null);
  const notificationsId = useId();
  const accountId = useId();

  useEffect(() => {
    if (!open) return;

    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !actionsRef.current?.contains(event.target)) setOpen(null);
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      (open === 'notifications' ? bellRef : accountRef).current?.focus();
      setOpen(null);
    }

    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [open]);

  function toggle(panel: Panel) {
    setOpen(current => current === panel ? null : panel);
  }

  const unread = newEnquiries ?? 0;
  return (
    <header className="admin-bar">
      <div className="admin-bar-inner">
        <div className="admin-context">
          <Link href="/admin" className="admin-mobile-brand" aria-label="Squaberry admin home">
            <Logo variant="mark" local alt="" />
          </Link>
          <span className="admin-context-root">Admin <AdminIcon name="right" /></span>
          <strong>{section.label}</strong>
        </div>
        <div className="admin-bar-actions" ref={actionsRef}>
          {notifications && <button
            type="button"
            className="admin-notifications"
            ref={bellRef}
            aria-label={unread ? `Notifications, ${unread} new ${unread === 1 ? 'enquiry' : 'enquiries'}` : 'Notifications'}
            aria-controls={notificationsId}
            aria-expanded={open === 'notifications'}
            onClick={() => toggle('notifications')}
          >
            <AdminIcon name="bell" />
            {unread > 0 && <span className="admin-notification-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
          </button>}
          {notifications && <div className="admin-popover" id={notificationsId} hidden={open !== 'notifications'}>
            <h2>Notifications</h2>
            <p>
              {newEnquiries === null ? 'Enquiry count unavailable.'
                : unread === 0 ? 'You’re all caught up.'
                : unread === 1 ? 'You have 1 new enquiry.' : `You have ${unread} new enquiries.`}
            </p>
            <Link
              className="admin-popover-action"
              href="/admin/enquiries?status=new"
              onClick={() => {
                bellRef.current?.focus();
                setOpen(null);
              }}
            >
              View new enquiries <AdminIcon name="right" />
            </Link>
          </div>}
          <button
            type="button"
            className="admin-account"
            ref={accountRef}
            aria-label="Admin account"
            aria-controls={accountId}
            aria-expanded={open === 'account'}
            onClick={() => toggle('account')}
          >
            <span className="admin-avatar"><AdminIcon name="user" /></span>
            <span className="admin-account-name">{name} <AdminIcon name="down" /></span>
          </button>
          <div className="admin-popover admin-account-popover" id={accountId} hidden={open !== 'account'}>
            <p>{who}</p>
            <Link className="admin-popover-action" href="/admin/profile" onClick={() => setOpen(null)}><AdminIcon name="user" /> Your profile</Link>
            <form action={logout}>
              <button className="admin-popover-action" type="submit"><AdminIcon name="logout" /> Log out</button>
            </form>
          </div>
        </div>
      </div>
    </header>
  );
}
