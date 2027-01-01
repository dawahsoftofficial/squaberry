// Team login roles and which admin sections each can open. No server-only code, so the Users page's
// client form can use the labels too. The site admin (ADMIN_EMAIL) and Administrators open everything.

export const teamRoles = ['administrator', 'business_developer', 'hr_finance', 'presentations'] as const;
export type TeamRole = (typeof teamRoles)[number];

export const adminSections = ['dashboard', 'enquiries', 'queries', 'products', 'clients', 'tasks', 'reports', 'drive', 'portfolio', 'users', 'api_keys', 'presentations'] as const;
export type AdminSection = (typeof adminSections)[number];

export const teamRoleLabels: Record<TeamRole, string> = {
  administrator: 'Administrator',
  business_developer: 'Developer', // the stored id keeps its first name, so existing logins carry on
  hr_finance: 'HR and Finance',
  presentations: 'Presentations only',
};

export const teamRoleSummaries: Record<TeamRole, string> = {
  administrator: 'Everything, including team logins.',
  business_developer: 'Tasks and the Drive (not its locked folders), and nothing else.',
  hr_finance: 'Clients (billing and invoices), Tasks, Reports, the Drive, team logins and the presentations.',
  presentations: 'The presentations and nothing else.',
};

/** Sections each role opens, home section first. */
export const roleSections: Record<TeamRole, readonly AdminSection[]> = {
  administrator: adminSections,
  business_developer: ['tasks', 'drive'],
  hr_finance: ['clients', 'tasks', 'reports', 'drive', 'users', 'presentations'],
  presentations: ['presentations'],
};

export const sectionPaths: Record<AdminSection, string> = {
  dashboard: '/admin',
  enquiries: '/admin/enquiries',
  queries: '/admin/queries',
  products: '/admin/products',
  clients: '/admin/clients',
  tasks: '/admin/tasks',
  reports: '/admin/reports',
  drive: '/admin/drive',
  portfolio: '/admin/portfolio',
  users: '/admin/users',
  api_keys: '/admin/api-keys',
  presentations: '/admin/presentations',
};

export const isTeamRole = (value: unknown): value is TeamRole => teamRoles.includes(value as TeamRole);

export function roleHome(role: TeamRole): string {
  return sectionPaths[roleSections[role][0]];
}

/** The section an admin path belongs to ("/admin" itself, and anything unknown, is the dashboard). */
export function sectionForPath(path: string): AdminSection {
  const found = adminSections.find(section => section !== 'dashboard' && (path === sectionPaths[section] || path.startsWith(`${sectionPaths[section]}/`)));
  return found ?? 'dashboard';
}

export function roleCanOpen(role: TeamRole, section: AdminSection): boolean {
  return roleSections[role].includes(section);
}

/** Locked drive folders (contracts, for example) are for the site admin, Administrators, HR and Finance. */
export const roleOpensLocked = (role: TeamRole) => role === 'administrator' || role === 'hr_finance';
