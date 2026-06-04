import {
  FolderKanbanIcon,
  HomeIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  MessageSquareIcon,
  SettingsIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export type NavGroup = {
  label: string;
  items: readonly NavItem[];
};

export const NAV = [
  {
    label: "Workspace",
    items: [
      { label: "Home", href: "/", icon: HomeIcon },
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboardIcon },
      { label: "Chat", href: "/chat", icon: MessageSquareIcon },
      { label: "Projects", href: "/projects", icon: FolderKanbanIcon },
      { label: "Settings", href: "/settings", icon: SettingsIcon },
    ],
  },
] as const satisfies readonly NavGroup[];

export const isActive = (href: string, pathname: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
