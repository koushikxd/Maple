"use client";

import { SidebarTrigger } from "@/components/ui/sidebar";

import { Breadcrumbs } from "./breadcrumbs";
import { UserMenu } from "./user-menu";

export const AppHeader = () => (
  <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
    <SidebarTrigger className="-ml-1" />
    <Breadcrumbs />
    <div className="ml-auto">
      <UserMenu />
    </div>
  </header>
);
