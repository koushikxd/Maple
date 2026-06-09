"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

import { useActiveProjectId, useProjectOverview } from "@/lib/api";

import { useNav } from "./nav";
import { NavGroup } from "./nav-group";
import { AppLogo, ProjectSwitcher } from "./project-switcher";
import { UserMenu } from "./user-menu";

const SidebarToggleButton = () => {
  const { state, toggleSidebar } = useSidebar();

  if (state === "expanded") {
    return (
      <Button
        className="absolute top-1/2 right-2 size-8 -translate-y-1/2 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        onClick={toggleSidebar}
        size="icon"
        variant="ghost"
      >
        <PanelLeftClose className="size-4" />
        <span className="sr-only">Toggle Sidebar</span>
      </Button>
    );
  }

  return (
    <div className="absolute top-1/2 left-1/2 size-10 -translate-x-1/2 -translate-y-1/2 rounded-md bg-sidebar opacity-0 transition-opacity group-hover:opacity-100">
      <Button
        className="size-full text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        onClick={toggleSidebar}
        size="icon"
        variant="ghost"
      >
        <PanelLeftOpen className="size-4" />
        <span className="sr-only">Toggle Sidebar</span>
      </Button>
    </div>
  );
};

export const AppSidebar = () => {
  const nav = useNav();
  const projectId = useActiveProjectId();
  const overview = useProjectOverview(projectId);

  const counts = overview
    ? {
        "/runs": overview.runs.length,
        "/reports": overview.reports.length,
        "/findings": overview.findings.length,
      }
    : undefined;

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="relative px-0">
        <AppLogo />
        <SidebarToggleButton />
      </SidebarHeader>
      <SidebarContent>
        <ProjectSwitcher />
        <SidebarSeparator className="mx-auto my-2 w-8 group-data-[collapsible=icon]:w-4" />
        {nav.map((group, index) => (
          <NavGroup counts={counts} group={group} key={group.label ?? index} />
        ))}
      </SidebarContent>
      <SidebarFooter className="px-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};
