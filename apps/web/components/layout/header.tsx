"use client";

import { CloudUploadIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAssistant } from "@/components/assistant/context";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { TwitchIcon } from "@/components/ui/twitch";
import { UploadDialog } from "@/components/upload/dialog";

export const AppHeader = () => {
  const pathname = usePathname();
  const { openAssistant } = useAssistant();
  const [uploadOpen, setUploadOpen] = useState(false);
  const isChatPage = pathname === "/chat" || pathname.startsWith("/chat/");

  // Show ⌘ on Mac, Ctrl elsewhere. Resolved client-side after mount to avoid
  // a hydration mismatch (navigator is unavailable on the server).
  const [mod, setMod] = useState("⌘");
  useEffect(() => {
    if (!navigator.platform.toUpperCase().startsWith("MAC")) {
      setMod("Ctrl");
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "u") {
        event.preventDefault();
        setUploadOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-2">
        <UploadDialog
          onOpenChange={setUploadOpen}
          open={uploadOpen}
          trigger={
            <Button size="sm" variant="outline">
              <CloudUploadIcon aria-hidden className="text-warning" />
              Upload
              <Kbd className="ml-1">{mod}U</Kbd>
            </Button>
          }
        />
        {isChatPage ? null : (
          <Button onClick={() => openAssistant()} size="sm" variant="outline">
            <TwitchIcon aria-hidden className="text-info" size={16} />
            Ask
            <Kbd className="ml-1">{mod}K</Kbd>
          </Button>
        )}
      </div>
    </header>
  );
};
