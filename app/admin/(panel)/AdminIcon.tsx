import { Bell, BriefcaseBusiness, Building2, ChevronDown, ChevronRight, ExternalLink, Inbox, KanbanSquare, LogOut, Package, Presentation, Trash2, User, Users, type LucideIcon } from 'lucide-react';

// Admin icons, also from Lucide.
const icons = {
  inbox: Inbox,
  queries: KanbanSquare,
  products: Package,
  clients: Building2,
  portfolio: BriefcaseBusiness,
  external: ExternalLink,
  trash: Trash2,
  bell: Bell,
  user: User,
  down: ChevronDown,
  right: ChevronRight,
  logout: LogOut,
  presentation: Presentation,
  users: Users,
} satisfies Record<string, LucideIcon>;

export default function AdminIcon({ name }: { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph className="admin-icon" size={20} strokeWidth={1.6} aria-hidden="true" focusable="false" />;
}
