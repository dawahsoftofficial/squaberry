// Team login roles and which admin sections each can open. No server-only code, so the Users page's
// client form can use the labels too. The site admin (ADMIN_EMAIL) and Administrators open everything.

export const teamRoles = ['administrator', 'business_developer', 'hr_finance', 'presentations'] as const;
export type TeamRole = (typeof teamRoles)[number];

export const adminSections = ['enquiries', 'queries', 'products', 'clients', 'tasks', 'portfolio', 'users', 'presentations'] as const;
export type AdminSection = (typeof adminSections)[number];

export const teamRoleLabels: Record<TeamRole, string> = {
  administrator: 'Administrator',
  business_developer: 'Business Developer',
  hr_finance: 'HR and Finance',
  presentations: 'Presentations only',
};

export const teamRoleSummaries: Record<TeamRole, string> = {
  administrator: 'Everything, including team logins.',
  business_developer: 'Enquiries, Queries, Products, Clients, Tasks and the presentations.',
  hr_finance: 'Clients (billing and invoices), Tasks, team logins and the presentations.',
  presentations: 'The presentations and nothing else.',
};

/** Sections each role opens, home section first. */
export const roleSections: Record<TeamRole, readonly AdminSection[]> = {
  administrator: adminSections,
  business_developer: ['enquiries', 'queries', 'products', 'clients', 'tasks', 'presentations'],
  hr_finance: ['clients', 'tasks', 'users', 'presentations'],
  presentations: ['presentations'],
};

export const sectionPaths: Record<AdminSection, string> = {
  enquiries: '/admin',
  queries: '/admin/queries',
  products: '/admin/products',
  clients: '/admin/clients',
  tasks: '/admin/tasks',
  portfolio: '/admin/portfolio',
  users: '/admin/users',
  presentations: '/admin/presentations',
};

export const isTeamRole = (value: unknown): value is TeamRole => teamRoles.includes(value as TeamRole);

export function roleHome(role: TeamRole): string {
  return sectionPaths[roleSections[role][0]];
}

/** The section an admin path belongs to ("/admin" and "/admin/enquiries/…" are Enquiries). */
export function sectionForPath(path: string): AdminSection {
  const found = adminSections.find(section => section !== 'enquiries' && (path === sectionPaths[section] || path.startsWith(`${sectionPaths[section]}/`)));
  return found ?? 'enquiries';
}

export function roleCanOpen(role: TeamRole, section: AdminSection): boolean {
  return roleSections[role].includes(section);
}
