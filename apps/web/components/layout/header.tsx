"use client";

import { Breadcrumbs } from "./breadcrumbs";

export const AppHeader = () => (
  <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
    <Breadcrumbs />
  </header>
);
