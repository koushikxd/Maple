"use client";

import { SparklesIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAssistant } from "@/components/assistant/context";
import {
  Composer,
  ExamplePrompts,
  Transcript,
  useAssistantThread,
} from "@/components/assistant/thread";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const AssistantPanel = () => {
  const { open, setOpen, prefill, clearPrefill, openAssistant } =
    useAssistant();
  const { turns, busy, submit } = useAssistantThread();

  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // ⌘K / Ctrl+K toggles the panel globally — a window subscription, the
  // legitimate use of an effect.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openAssistant();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAssistant]);

  // Consume a one-shot prefill request from elsewhere in the app.
  useEffect(() => {
    if (prefill !== null) {
      setDraft(prefill);
      clearPrefill();
    }
  }, [prefill, clearPrefill]);

  // Keep the newest turn in view as the transcript grows.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [turns.length]);

  const onSend = () => {
    submit(draft);
    setDraft("");
  };

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetContent className="w-full gap-0 sm:max-w-md" side="right">
        <SheetHeader className="border-foreground/[0.06] border-b">
          <SheetTitle className="flex items-center gap-2">
            <SparklesIcon
              aria-hidden
              className="size-4 text-muted-foreground"
            />
            Assistant
          </SheetTitle>
          <SheetDescription>
            Ask about this project's runs, reports, and findings.
          </SheetDescription>
        </SheetHeader>

        <div
          className="no-scrollbar flex-1 overflow-auto px-4 py-5"
          ref={scrollRef}
        >
          {turns.length === 0 ? (
            <ExamplePrompts onPick={setDraft} />
          ) : (
            <Transcript turns={turns} />
          )}
        </div>

        <div className="border-foreground/[0.06] border-t p-3">
          <Composer
            busy={busy}
            onChange={setDraft}
            onSubmit={onSend}
            value={draft}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};
