import {
  Bell,
  Camera,
  CalendarDays,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  House,
  Inbox,
  Info,
  Kanban,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  Settings,
  SlidersHorizontal,
  TriangleAlert,
  Sun,
  Video,
  Workflow,
  X,
  Zap,
} from "lucide-react";

// Every icon admissions screens draw, behind this one lookup (DESIGN.md §4; ported from design/platform/lib/icons.tsx).
// Lucide only, drawn in currentColor, stroke 1.9, shown with its word, never alone. Screens name a concept
// (<Icon name="today">), never a Lucide icon, so an unknown concept is a type error. Later screens add their concepts here.
export const ICONS = {
  // the sidebar's doors (ADR 0014 §3)
  today: Sun,
  calendar: CalendarDays,
  inbox: Inbox,
  pipeline: Kanban,
  parents: House,
  notifications: Bell,
  report: ChartColumn,
  dashboard: LayoutDashboard,
  "admissions-settings": SlidersHorizontal,
  flows: Workflow,
  automations: Zap,
  setup: Settings,
  // the bar and the sidebar's controls
  "sign-out": LogOut,
  menu: Menu,
  collapse: PanelLeftClose,
  expand: PanelLeftOpen,
  close: X,
  // Report a problem in the bar (ADR 0058): its drawing, and Capture this page
  problem: TriangleAlert,
  capture: Camera,
  // S-admissions-settings: add a setting, and a change-log line
  add: Plus,
  edit: Pencil,
  // the Calendar (ADR 0040): the three kinds of meeting, and month paging
  campus: MapPin,
  virtual: Video,
  phone: Phone,
  call: PhoneCall,
  previous: ChevronLeft,
  next: ChevronRight,
  // a lead card's details (the whole lead, formatted, when the card can't hold it)
  details: Info,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

/** The sizes the design names: 16 in a table, 20 in a row or a button, 24 in a heading. */
export const ICON_SIZE = { table: 16, row: 20, heading: 24 } as const;

export function Icon({ name, size = ICON_SIZE.row, className }: { name: IconName; size?: number; className?: string }) {
  const Drawn = ICONS[name];
  return <Drawn size={size} strokeWidth={1.9} aria-hidden="true" data-icon={name} className={className} />;
}
