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
};

export const NavGroup = ({ group }: NavGroupProps) => {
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

          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                <Link href={item.href}>
                  <Icon aria-hidden />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
};
