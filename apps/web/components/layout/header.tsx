"use client";

import { SparklesIcon } from "lucide-react";

import { useAssistant } from "@/components/assistant/context";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { UploadDialog } from "@/components/upload/dialog";

import { UserMenu } from "./user-menu";

export const AppHeader = () => {
  const { openAssistant } = useAssistant();

  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <SidebarTrigger className="-ml-1" />
      <div className="ml-auto flex items-center gap-2">
        <UploadDialog
          trigger={
            <Button size="sm" variant="ghost">
              Upload
            </Button>
          }
        />
        <Button onClick={() => openAssistant()} size="sm" variant="outline">
          <SparklesIcon aria-hidden />
          Ask
          <Kbd className="ml-1">⌘K</Kbd>
        </Button>
        <UserMenu />
      </div>
    </header>
  );
};
