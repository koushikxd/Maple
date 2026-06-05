"use client";

import { useParams } from "next/navigation";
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

/**
 * Nav built from the active route param — the URL is the project selector.
 * "Projects" (index) is always present; the project-scoped items only appear
 * once a `projectId` is in scope (i.e. inside `/dashboard/[projectId]/...`).
 */
export const useNav = (): readonly NavGroup[] => {
  const params = useParams<{ projectId?: string }>();
  const projectId = params?.projectId;

  const projectItems: readonly NavItem[] = projectId
    ? [
        {
          label: "Dashboard",
          href: `/dashboard/${projectId}`,
          icon: ChartLineIcon,
        },
        {
          label: "Chat",
          href: `/dashboard/${projectId}/chat`,
          icon: MessageCircleCheckIcon,
        },
        {
          label: "Settings",
          href: `/dashboard/${projectId}/settings`,
          icon: SettingsIcon,
        },
      ]
    : [];

  return [
    {
      label: "Workspace",
      items: [
        { label: "Projects", href: "/", icon: HomeIcon },
        ...projectItems,
      ],
    },
  ];
};

export const isActive = (href: string, pathname: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
