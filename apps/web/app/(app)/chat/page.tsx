"use client";

import { useAssistant } from "@/components/assistant/context";
import {
  Composer,
  ExamplePrompts,
  Transcript,
} from "@/components/assistant/thread";
import { useScrollToBottom } from "@/hooks/use-scroll-to-bottom";

const Page = () => {
  const { turns, busy, draft, setDraft, send } = useAssistant();
  const scrollRef = useScrollToBottom<HTMLDivElement>(turns.length);

  const empty = turns.length === 0;

  return (
    <div className="relative mx-auto flex h-full w-full max-w-2xl flex-col">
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
              onSubmit={send}
              value={draft}
            />
            <ExamplePrompts onPick={setDraft} />
          </div>
        </div>
      ) : (
        <>
          <div
            className="no-scrollbar flex-1 overflow-auto py-8 pb-32"
            ref={scrollRef}
          >
            <Transcript turns={turns} />
          </div>
          <div className="absolute right-0 bottom-0 left-0 w-full bg-gradient-to-t from-background via-background to-transparent pt-12 pb-6">
            <Composer
              busy={busy}
              onChange={setDraft}
              onSubmit={send}
              value={draft}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default Page;
