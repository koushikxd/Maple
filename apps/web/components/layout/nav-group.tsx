"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

import { isActive, type NavGroup as NavGroupShape } from "./nav";

type NavGroupProps = {
  group: NavGroupShape;
  counts?: Record<string, number>;
};

export const NavGroup = ({ group, counts }: NavGroupProps) => {
  const pathname = usePathname();

  return (
    <SidebarGroup>
      {group.label && (
        <SidebarGroupLabel className="group-data-[collapsible=icon]:mt-0">
          {group.label}
        </SidebarGroupLabel>
      )}
      <SidebarMenu className="gap-1">
        {group.items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, pathname);
          const count = counts?.[item.href];

          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                <Link className="flex w-full items-center" href={item.href}>
                  <Icon aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {count !== undefined && (
                    <span className="ml-auto text-muted-foreground text-xs tabular-nums">
                      {count > 10 ? "10+" : count}
                    </span>
                  )}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
};
