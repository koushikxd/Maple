"use client";

import { ArrowUpIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { Streamdown } from "streamdown";

import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Spinner } from "@/components/ui/spinner";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { cn } from "@/lib/utils";

/** A single question→answer exchange in an assistant transcript. */
export type Turn = {
  id: string;
  question: string;
  answer?: string;
  citations?: readonly Evidence[];
  status: "pending" | "done" | "error";
};

/** Suggested prompts shown before the first question, shared by both surfaces. */
export const EXAMPLES = [
  "What regressed in the latest run?",
  "Summarize the open findings.",
  "Why did p95 latency increase?",
  "Is the latest regression signal or noise?",
];

const TurnAnswer = ({ turn }: { turn: Turn }) => {
  if (turn.status === "pending" && !turn.answer) {
    return (
      <span className="flex items-center gap-2 text-muted-foreground text-sm">
        <ThinkingIndicator className="size-5" />
        <span className="animate-[text-shimmer_2s_linear_infinite] bg-[length:200%_100%] bg-[linear-gradient(110deg,var(--muted-foreground),45%,var(--foreground),55%,var(--muted-foreground))] bg-clip-text text-transparent">
          Thinking…
        </span>
      </span>
    );
  }

  if (turn.status === "error") {
    return (
      <p className="whitespace-pre-wrap text-destructive text-sm leading-relaxed">
        {turn.answer}
      </p>
    );
  }

  return (
    <Streamdown
      className={cn(
        "text-foreground/90 text-sm leading-relaxed [&>:first-child]:mt-0 [&>:last-child]:mb-0",
        turn.status === "pending" && "animate-pulse opacity-80"
      )}
    >
      {turn.answer ?? ""}
    </Streamdown>
  );
};

const TurnView = ({ turn }: { turn: Turn }) => (
  <div className="space-y-4">
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-lg bg-foreground/10 px-3 py-2 text-foreground text-sm">
        {turn.question}
      </p>
    </div>
    <div className="space-y-2">
      <TurnAnswer turn={turn} />
      {turn.citations && turn.citations.length > 0 ? (
        <EvidenceList evidence={turn.citations} />
      ) : null}
    </div>
  </div>
);

/** The conversation transcript — one block per turn. */
export const Transcript = ({ turns }: { turns: readonly Turn[] }) => (
  <div className="space-y-8">
    {turns.map((turn) => (
      <TurnView key={turn.id} turn={turn} />
    ))}
  </div>
);

/** Empty-state suggested prompts; clicking one seeds the composer draft. */
export const ExamplePrompts = ({
  onPick,
}: {
  onPick: (text: string) => void;
}) => (
  <div className="space-y-3">
    <p className="text-center text-muted-foreground/60 text-xs">
      Try these examples
    </p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {EXAMPLES.map((example) => (
        <button
          className="rounded-xl border border-foreground/8 px-3.5 py-2.5 text-left text-muted-foreground text-sm transition-all duration-150 hover:border-foreground/15 hover:bg-muted/60 hover:text-foreground focus-visible:outline-none dark:border-white/8 dark:hover:border-white/15 dark:hover:bg-white/[0.04]"
          key={example}
          onClick={() => onPick(example)}
          type="button"
        >
          {example}
        </button>
      ))}
    </div>
  </div>
);

/** Auto-resizing textarea + send button. Enter submits, Shift+Enter newlines. */
export const Composer = ({
  value,
  onChange,
  onSubmit,
  busy,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 384)}px`;
  }, [value]);

  const hasContent = value.trim().length > 0;

  return (
    <div className="relative mx-auto w-full font-sans">
      <div
        className={cn(
          "relative z-10 flex cursor-text flex-col items-stretch rounded-2xl border bg-card transition-all duration-200",
          "shadow-sm focus-within:shadow-md hover:shadow-md",
          "border-border dark:border-white/[0.12] dark:shadow-none dark:hover:border-white/20 dark:focus-within:border-white/20"
        )}
      >
        <div className="flex flex-col gap-2 px-3 pt-3 pb-2">
          {/* textarea */}
          <div className="min-h-[2.5rem] w-full pl-1">
            <textarea
              className="block w-full resize-none overflow-hidden border-0 bg-transparent py-0 text-base text-foreground leading-relaxed outline-none placeholder:text-muted-foreground focus:ring-0"
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
              placeholder="Ask a question…"
              ref={textareaRef}
              rows={1}
              style={{ minHeight: "1.5em" }}
              value={value}
            />
          </div>

          {/* send */}
          <div className="flex w-full items-center justify-end">
            <button
              aria-label="Send message"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-150 active:scale-95",
                hasContent && !busy
                  ? "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                  : "cursor-default bg-primary/30 text-primary-foreground/60"
              )}
              disabled={!hasContent || busy}
              onClick={onSubmit}
              type="button"
            >
              {busy ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <ArrowUpIcon aria-hidden className="h-4 w-4" />
              )}
              <span className="sr-only">Send</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
