"use client";

import { MoonIcon, PanelLeftClose, PanelLeftOpen, SunIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { useTheme } from "@/components/providers/theme";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

import { useNav } from "./nav";
import { NavGroup } from "./nav-group";

const ThemeToggle = () => {
  const { mounted, resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  if (!mounted) {
    return (
      <SidebarMenuButton tooltip="Toggle Theme">
        <MoonIcon aria-hidden />
        <span>Toggle Theme</span>
      </SidebarMenuButton>
    );
  }

  return (
    <SidebarMenuButton
      onClick={() => setTheme(dark ? "light" : "dark")}
      tooltip={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
      <span>{dark ? "Light Mode" : "Dark Mode"}</span>
    </SidebarMenuButton>
  );
};

export const AppSidebar = () => {
  const { state, toggleSidebar } = useSidebar();
  const nav = useNav();

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="px-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!px-2 px-2"
              onClick={(e) => {
                if (state === "collapsed") {
                  e.preventDefault();
                  toggleSidebar();
                }
              }}
              size="lg"
              tooltip="Maple"
            >
              <Link className="group/app-icon" href="/">
                <span className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg">
                  <Image
                    alt="Maple Logo"
                    className={cn(
                      "size-full rounded-lg object-cover",
                      state === "collapsed" && "group-hover/app-icon:hidden"
                    )}
                    height={128}
                    loading="eager"
                    src="/logo.jpeg"
                    width={128}
                  />
                  {state === "collapsed" && (
                    <PanelLeftOpen
                      aria-hidden
                      className="hidden size-4 group-hover/app-icon:block"
                    />
                  )}
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-heading font-semibold">
                    Maple
                  </span>
                  <span className="truncate text-muted-foreground text-xs">
                    Performance signals
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
            <SidebarMenuAction
              className="!top-1/2 !-translate-y-1/2"
              onClick={toggleSidebar}
              showOnHover
            >
              <PanelLeftClose />
              <span className="sr-only">Toggle Sidebar</span>
            </SidebarMenuAction>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {nav.map((group) => (
          <NavGroup group={group} key={group.label} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <ThemeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};
