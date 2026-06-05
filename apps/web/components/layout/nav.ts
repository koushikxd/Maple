"use client";

import { ActivityIcon, FileTextIcon, InboxIcon } from "lucide-react";
import type { ElementType } from "react";

import { ChartLineIcon } from "@/components/ui/chart-line";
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

/**
 * Project-scoped nav. The active project lives in a cookie (not the URL), so
 * routes are flat and stable — `/`, `/chat`, `/settings`. Switching projects in
 * the sidebar keeps you on the same section.
 */
const NAV: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", href: "/", icon: ChartLineIcon },
      { label: "Runs", href: "/runs", icon: ActivityIcon },
      { label: "Reports", href: "/reports", icon: FileTextIcon },
      { label: "Findings", href: "/findings", icon: InboxIcon },
      { label: "Chat", href: "/chat", icon: MessageCircleCheckIcon },
      { label: "Settings", href: "/settings", icon: SettingsIcon },
    ],
  },
];

export const useNav = (): readonly NavGroup[] => NAV;

export const isActive = (href: string, pathname: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
