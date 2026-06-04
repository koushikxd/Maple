import type { ElementType } from "react";

import { ChartLineIcon } from "@/components/ui/chart-line";
import { HomeIcon } from "@/components/ui/home";
import { MessageCircleCheckIcon } from "@/components/ui/message-circle-check";
import { SettingsIcon } from "@/components/ui/settings";

type NavIcon = ElementType<{
  "aria-hidden"?: boolean;
  animate?: boolean;
  className?: string;
}>;

export type NavItem = {
  label: string;
  href: string;
  icon: NavIcon;
};

export type NavGroup = {
  label: string;
  items: readonly NavItem[];
};

export const NAV: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Home", href: "/", icon: HomeIcon },
      { label: "Dashboard", href: "/dashboard", icon: ChartLineIcon },
      { label: "Chat", href: "/chat", icon: MessageCircleCheckIcon },
      { label: "Settings", href: "/settings", icon: SettingsIcon },
    ],
  },
] as const;

export const isActive = (href: string, pathname: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
