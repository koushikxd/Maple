"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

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
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="group-data-[collapsible=icon]:!mt-0">
        {group.label}
      </SidebarGroupLabel>
      <SidebarMenu className="gap-1" onMouseLeave={() => setHoveredHref(null)}>
        {group.items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, pathname);
          const isHovered = hoveredHref === item.href;
          const showIndicator = isHovered || (hoveredHref === null && active);

          return (
            <SidebarMenuItem
              className="relative"
              key={item.href}
              onMouseEnter={() => setHoveredHref(item.href)}
            >
              {showIndicator && (
                <motion.div
                  className="absolute inset-0 rounded-md bg-sidebar-accent"
                  initial={false}
                  layoutId={`sidebar-active-indicator-${group.label}`}
                  transition={{
                    type: "spring",
                    stiffness: 250,
                    damping: 25,
                  }}
                />
              )}
              <SidebarMenuButton
                asChild
                className="relative z-10 bg-transparent hover:bg-transparent data-active:bg-transparent data-open:hover:bg-transparent"
                isActive={active}
                tooltip={item.label}
              >
                <Link href={item.href}>
                  <Icon animate={isHovered} aria-hidden />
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
