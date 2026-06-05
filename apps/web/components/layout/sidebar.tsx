"use client";

import { MoonIcon, SunIcon } from "lucide-react";

import { useTheme } from "@/components/providers/theme";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

import { useNav } from "./nav";
import { NavGroup } from "./nav-group";
import { ProjectSwitcher } from "./project-switcher";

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
  const nav = useNav();

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="px-0">
        <ProjectSwitcher />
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
