"use client";

import { useState } from "react";

import {
  Composer,
  ExamplePrompts,
  Transcript,
  useAssistantThread,
} from "@/components/assistant/thread";
import { useScrollToBottom } from "@/hooks/use-scroll-to-bottom";

const Page = () => {
  const { turns, busy, submit } = useAssistantThread();
  const [draft, setDraft] = useState("");
  const scrollRef = useScrollToBottom<HTMLDivElement>(turns.length);

  const onSend = () => {
    submit(draft);
    setDraft("");
  };

  const empty = turns.length === 0;

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
      {empty ? (
        <div className="flex flex-1 flex-col justify-center gap-8 py-12">
          <div className="space-y-2">
            <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
              Assistant
            </p>
            <h1 className="font-semibold text-3xl tracking-tight">
              Ask about this project
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Grounded in this project's runs, reports, and findings — every
              answer cites the evidence it drew from.
            </p>
          </div>
          <ExamplePrompts onPick={setDraft} />
        </div>
      ) : (
        <div className="no-scrollbar flex-1 overflow-auto py-8" ref={scrollRef}>
          <Transcript turns={turns} />
        </div>
      )}

      <div className="sticky bottom-0 bg-background pt-3 pb-6">
        <Composer
          busy={busy}
          onChange={setDraft}
          onSubmit={onSend}
          value={draft}
        />
      </div>
    </div>
  );
};

export default Page;
