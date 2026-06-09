"use client";

import type { ReactNode } from "react";

import { AssistantProvider } from "@/components/assistant/context";
import { AssistantPanel } from "@/components/assistant/panel";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

import { AppHeader } from "./header";
import { AppSidebar } from "./sidebar";

type ShellProps = {
  children: ReactNode;
};

export const Shell = ({ children }: ShellProps) => (
  <TooltipProvider>
    <AssistantProvider>
      <SidebarProvider className="h-svh overflow-hidden">
        <AppSidebar />
        <SidebarInset className="min-h-0 overflow-hidden bg-neutral-[#222222]! transition-[margin,width] duration-500 ease-in-out">
          <AppHeader />
          <div className="no-scrollbar flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
      <AssistantPanel />
    </AssistantProvider>
  </TooltipProvider>
);
