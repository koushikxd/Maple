"use client";

import { CornerDownLeftIcon } from "lucide-react";
import { useState } from "react";

import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useActiveProjectId, useAskAssistant } from "@/lib/api";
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
];

/**
 * Owns the assistant conversation: the turn list, busy flag, and the `ask`
 * action call with optimistic pending/done/error transitions. Shared by the
 * ⌘K panel and the full-page `/chat` surface so the ask flow lives in one place.
 */
export const useAssistantThread = () => {
  const projectId = useActiveProjectId();
  const ask = useAskAssistant();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async (raw: string) => {
    const question = raw.trim();
    if (!question || busy) {
      return;
    }

    const id = crypto.randomUUID();
    setTurns((prev) => [...prev, { id, question, status: "pending" }]);
    setBusy(true);

    const patch = (turn: Turn) =>
      setTurns((prev) => prev.map((t) => (t.id === id ? turn : t)));

    try {
      const result = await ask({ projectId, question });
      patch({
        id,
        question,
        answer: result.answer,
        citations: result.citations as readonly Evidence[],
        status: "done",
      });
    } catch (cause) {
      patch({
        id,
        question,
        answer:
          cause instanceof Error
            ? cause.message
            : "The assistant could not answer that.",
        status: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  return { turns, busy, submit };
};

const TurnView = ({ turn }: { turn: Turn }) => (
  <div className="space-y-2.5">
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-muted px-3 py-2 text-foreground text-sm">
        {turn.question}
      </p>
    </div>
    <div className="space-y-2">
      {turn.status === "pending" ? (
        <span className="flex items-center gap-2 text-muted-foreground text-sm">
          <Spinner className="size-3.5" />
          Thinking…
        </span>
      ) : (
        <p
          className={cn(
            "whitespace-pre-wrap text-sm leading-relaxed",
            turn.status === "error" ? "text-destructive" : "text-foreground/90"
          )}
        >
          {turn.answer}
        </p>
      )}
      {turn.citations && turn.citations.length > 0 ? (
        <EvidenceList evidence={turn.citations} />
      ) : null}
    </div>
  </div>
);

/** The conversation transcript — one block per turn. */
export const Transcript = ({ turns }: { turns: readonly Turn[] }) => (
  <div className="space-y-5">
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
    <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
      Try asking
    </p>
    <div className="space-y-1.5">
      {EXAMPLES.map((example) => (
        <button
          className="block w-full rounded-lg border border-foreground/10 px-3 py-2 text-left text-foreground/80 text-sm transition-colors hover:border-foreground/25 hover:bg-muted"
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

/** Textarea + send button. Enter submits, Shift+Enter inserts a newline. */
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
}) => (
  <form
    onSubmit={(event) => {
      event.preventDefault();
      onSubmit();
    }}
  >
    <div className="relative">
      <Textarea
        className="max-h-40 min-h-[3.25rem] resize-none pr-11"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSubmit();
          }
        }}
        placeholder="Ask a question…"
        value={value}
      />
      <Button
        className="absolute right-2 bottom-2"
        disabled={busy || value.trim().length === 0}
        size="icon-sm"
        type="submit"
      >
        {busy ? <Spinner /> : <CornerDownLeftIcon aria-hidden />}
        <span className="sr-only">Send</span>
      </Button>
    </div>
  </form>
);
