"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useAssistant } from "@/components/assistant/context";
import {
  Composer,
  ExamplePrompts,
  Transcript,
} from "@/components/assistant/thread";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TwitchIcon } from "@/components/ui/twitch";
import { useScrollToBottom } from "@/hooks/use-scroll-to-bottom";

export const AssistantPanel = () => {
  const pathname = usePathname();
  const { open, setOpen, openAssistant, turns, busy, draft, setDraft, send } =
    useAssistant();
  const isChatPage = pathname === "/chat" || pathname.startsWith("/chat/");

  const scrollRef = useScrollToBottom<HTMLDivElement>(turns.length);

  // ⌘K / Ctrl+K toggles the panel globally — a window subscription, the
  // legitimate use of an effect.
  useEffect(() => {
    if (isChatPage) {
      return;
    }

    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openAssistant();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isChatPage, openAssistant]);

  useEffect(() => {
    if (isChatPage && open) {
      setOpen(false);
    }
  }, [isChatPage, open, setOpen]);

  if (isChatPage) {
    return null;
  }

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetContent
        className="w-full gap-0 data-[side=right]:sm:max-w-2xl"
        side="right"
      >
        <SheetHeader className="border-foreground/[0.06] border-b">
          <SheetTitle className="flex items-center gap-2">
            <TwitchIcon aria-hidden className="text-info" size={16} />
            Assistant
          </SheetTitle>
          <SheetDescription>
            Ask about this project's runs, reports, and findings.
          </SheetDescription>
        </SheetHeader>

        <div
          className="no-scrollbar flex-1 overflow-auto px-4 pt-5 pb-32"
          ref={scrollRef}
        >
          {turns.length === 0 ? (
            <ExamplePrompts onPick={setDraft} />
          ) : (
            <Transcript turns={turns} />
          )}
        </div>

        <div className="absolute right-0 bottom-0 left-0 bg-gradient-to-t from-background via-background to-transparent px-4 pt-12 pb-6">
          <Composer
            busy={busy}
            onChange={setDraft}
            onSubmit={send}
            value={draft}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};
