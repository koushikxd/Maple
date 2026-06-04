"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

import { AppHeader } from "./header";
import { AppSidebar } from "./sidebar";

type ShellProps = {
  children: ReactNode;
};

export const Shell = ({ children }: ShellProps) => {
  const pathname = usePathname();
  const defaultOpen = pathname !== "/";

  if (pathname.startsWith("/auth")) {
    return <>{children}</>;
  }

  return (
    <TooltipProvider>
      <SidebarProvider
        className="h-svh overflow-hidden"
        defaultOpen={defaultOpen}
      >
        <AppSidebar />
        <SidebarInset className="min-h-0 overflow-hidden transition-[margin,width] duration-500 ease-in-out">
          <AppHeader />
          <div className="no-scrollbar flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
};
