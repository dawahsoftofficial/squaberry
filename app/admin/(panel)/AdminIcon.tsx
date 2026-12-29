import { Bell, BriefcaseBusiness, Building2, CalendarClock, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, ClipboardCopy, CloudUpload, Copy, DoorOpen, Download, ExternalLink, Eye, FileText, Globe, GripVertical, ImagePlus, Inbox, KanbanSquare, LayoutDashboard, ListChecks, ListPlus, Lock, LogOut, Maximize2, MessageSquare, Mic, MoreHorizontal, Package, PanelLeftClose, PanelLeftOpen, Paperclip, Pencil, Plus, Presentation, Settings2, Share2, Sparkles, Square, Trash2, TriangleAlert, User, UserPlus, Users, X, type LucideIcon } from 'lucide-react';

// Admin icons, also from Lucide.
const icons = {
  dashboard: LayoutDashboard,
  signoff: ClipboardCheck,
  copy: Copy,
  globe: Globe,
  calendar: CalendarClock,
  alert: TriangleAlert,
  inbox: Inbox,
  queries: KanbanSquare,
  products: Package,
  clients: Building2,
  tasks: ListChecks,
  settings: Settings2,
  plus: Plus,
  addChild: ListPlus,
  more: MoreHorizontal,
  grip: GripVertical,
  close: X,
  open: Maximize2,
  comment: MessageSquare,
  paperclip: Paperclip,
  assign: UserPlus,
  check: Check,
  file: FileText,
  download: Download,
  upload: CloudUpload,
  panelClose: PanelLeftClose,
  panelOpen: PanelLeftOpen,
  portfolio: BriefcaseBusiness,
  external: ExternalLink,
  trash: Trash2,
  bell: Bell,
  user: User,
  down: ChevronDown,
  right: ChevronRight,
  left: ChevronLeft,
  logout: LogOut,
  presentation: Presentation,
  office: DoorOpen,
  users: Users,
  mic: Mic,
  stop: Square,
  sparkles: Sparkles,
  picture: ImagePlus,
  copyPrompt: ClipboardCopy,
  share: Share2,
  lock: Lock,
  eye: Eye,
  pencil: Pencil,
} satisfies Record<string, LucideIcon>;

export type AdminIconName = keyof typeof icons;

export default function AdminIcon({ name }: { name: AdminIconName }) {
  const Glyph = icons[name];
  return <Glyph className="admin-icon" size={20} strokeWidth={1.6} aria-hidden="true" focusable="false" />;
}
