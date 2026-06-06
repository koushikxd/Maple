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
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-12">
          <div className="w-full space-y-1.5 text-center">
            <h1 className="font-semibold text-3xl tracking-tight">
              Ask about this project
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Grounded in this project's runs, reports, and findings. Every
              answer cites the evidence it drew from.
            </p>
          </div>

          <div className="w-full space-y-6">
            <Composer
              busy={busy}
              onChange={setDraft}
              onSubmit={onSend}
              value={draft}
            />
            <ExamplePrompts
              onPick={(text) => {
                setDraft(text);
              }}
            />
          </div>
        </div>
      ) : (
        <>
          <div
            className="no-scrollbar flex-1 overflow-auto py-8"
            ref={scrollRef}
          >
            <Transcript turns={turns} />
          </div>
          <div className="sticky bottom-0 bg-background pt-3 pb-6">
            <Composer
              busy={busy}
              onChange={setDraft}
              onSubmit={onSend}
              value={draft}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default Page;
