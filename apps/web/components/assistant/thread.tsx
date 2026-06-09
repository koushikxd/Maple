"use client";

import {
  ActivityIcon,
  ArrowUpIcon,
  BookOpenIcon,
  BoxIcon,
  FileTextIcon,
  GaugeIcon,
  PlugIcon,
  ScrollTextIcon,
  WorkflowIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Streamdown } from "streamdown";

import type { Evidence } from "@/components/evidence/evidence-list";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { useSmoothText } from "@/hooks/use-smooth-text";
import { cn } from "@/lib/utils";

/** A single question→answer exchange in an assistant transcript. */
export type Turn = {
  id: string;
  question: string;
  answer?: string;
  citations?: readonly Evidence[];
  toolNames?: string[];
  status: "pending" | "done" | "error";
};

/** Suggested prompts shown before the first question, shared by both surfaces. */
export const EXAMPLES = [
  "What regressed in the latest run?",
  "Summarize the open findings.",
  "Why did p95 latency increase?",
  "Is the latest regression signal or noise?",
];

const SHIMMER =
  "animate-[text-shimmer_2s_linear_infinite] bg-[length:200%_100%] bg-[linear-gradient(110deg,var(--muted-foreground),45%,var(--foreground),55%,var(--muted-foreground))] bg-clip-text text-transparent";

const TOOL_LABELS: Record<string, string> = {
  "run-list": "Searching runs",
  "run-get": "Reading run details",
  "metric-search": "Searching metrics",
  "series-read": "Reading time-series",
  "finding-list": "Searching findings",
  "extract-search": "Searching raw output",
  "artifact-read": "Reading artifact",
  "report-list": "Searching reports",
  "report-get": "Reading report",
  "report-steps": "Reading report steps",
  "prometheus-query": "Querying Prometheus",
};

const STREAM_ANIMATION = {
  animation: "blurIn",
  duration: 240,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sep: "word",
  stagger: 14,
} as const;

const unsubscribeFromHydration = () => undefined;
const subscribeToHydration = () => unsubscribeFromHydration;
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

const useHydrated = () =>
  useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydratedSnapshot
  );

const resizeTextarea = (el: HTMLTextAreaElement) => {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 384)}px`;
};

const AnswerMarkdown = ({
  answer,
  streaming,
}: {
  answer: string;
  streaming: boolean;
}) => (
  <Streamdown
    animated={STREAM_ANIMATION}
    className="text-foreground/90 text-sm leading-relaxed [&>:first-child]:mt-0 [&>:last-child]:mb-0"
    isAnimating={streaming}
    mode={streaming ? "streaming" : "static"}
  >
    {answer}
  </Streamdown>
);

const StreamingAnswer = ({ answer }: { answer: string }) => {
  const smooth = useSmoothText(answer);
  return <AnswerMarkdown answer={smooth} streaming />;
};

const TurnAnswer = ({ turn }: { turn: Turn }) => {
  const streaming = turn.status === "pending";

  if (turn.status === "pending" && !turn.answer) {
    const lastTool = turn.toolNames?.[turn.toolNames.length - 1];
    const activeLabel = lastTool
      ? (TOOL_LABELS[lastTool] ?? "Searching resources")
      : "Thinking";

    return (
      <span className="flex items-center gap-2 text-muted-foreground text-sm">
        <ThinkingIndicator className="size-5" />
        <span className="relative inline-flex h-5 items-center overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
              className={cn("whitespace-nowrap", SHIMMER)}
              exit={{ y: -20, opacity: 0, filter: "blur(4px)" }}
              initial={{ y: 20, opacity: 0, filter: "blur(4px)" }}
              key={activeLabel}
              transition={{
                duration: 0.5,
                type: "spring",
                bounce: 0,
                visualDuration: 0.4,
              }}
            >
              {activeLabel}…
            </motion.span>
          </AnimatePresence>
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

  const answer = turn.answer ?? "";
  return streaming ? (
    <StreamingAnswer answer={answer} />
  ) : (
    <AnswerMarkdown answer={answer} streaming={false} />
  );
};

const ResourcesButton = ({ evidence }: { evidence: readonly Evidence[] }) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className="!cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[#4E7D46]/30 bg-background px-2.5 py-1 text-[#4E7D46] text-xs transition-colors hover:border-[#4E7D46] hover:bg-[#4E7D46]/5"
        onClick={() => setOpen(true)}
        type="button"
      >
        <BookOpenIcon className="size-3" />
        Resources
        <span className="rounded-full bg-[#4E7D46]/10 px-1.5 py-0.5 font-mono text-[10px]">
          {evidence.length}
        </span>
      </button>

      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent className="sm:max-w-md" side="right">
          <SheetHeader>
            <SheetTitle>Resources</SheetTitle>
            <SheetDescription>
              {evidence.length} sources referenced in this response
            </SheetDescription>
          </SheetHeader>
          <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-6">
            <div className="space-y-4">
              {Object.entries(
                evidence.reduce<Record<string, Evidence[]>>((groups, item) => {
                  const key = item.kind;
                  if (!groups[key]) groups[key] = [];
                  groups[key].push(item);
                  return groups;
                }, {})
              ).map(([kind, items]) => (
                <div className="space-y-2" key={kind}>
                  <h4 className="font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-wider">
                    {kind}s
                  </h4>
                  <div className="space-y-2">
                    {items.map((item) => (
                      <EvidenceChip
                        item={item}
                        key={`${item.kind}:${item.id}`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

const hrefForEvidence = (item: Evidence): string | null => {
  if (item.kind === "run") {
    return `/runs/${item.id}`;
  }

  if (item.kind === "report") {
    return `/reports/${item.id}`;
  }

  return null;
};

const EvidenceChip = ({ item }: { item: Evidence }) => {
  const href = hrefForEvidence(item);
  const meta = {
    connection: { icon: PlugIcon, tag: "connection" },
    metric: { icon: GaugeIcon, tag: "metric" },
    artifact: { icon: BoxIcon, tag: "artifact" },
    extract: { icon: ScrollTextIcon, tag: "extract" },
    step: { icon: WorkflowIcon, tag: "step" },
    run: { icon: ActivityIcon, tag: "run" },
    report: { icon: FileTextIcon, tag: "report" },
  } as const;
  const { icon: Icon } = meta[item.kind];

  const content = (
    <div className="flex items-center gap-2 rounded-lg border border-[#4E7D46]/20 bg-background px-3 py-2 text-sm transition-colors hover:border-[#4E7D46]/50 hover:bg-[#4E7D46]/5">
      <Icon className="size-3.5 shrink-0 text-[#4E7D46]" />
      <span className="truncate text-foreground/80">{item.label}</span>
    </div>
  );

  if (href) {
    return (
      <Link className="block" href={href}>
        {content}
      </Link>
    );
  }

  return content;
};

const TurnView = ({ turn }: { turn: Turn }) => {
  const hasCitations = turn.citations && turn.citations.length > 0;
  const showResources = turn.status === "done" && hasCitations;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-lg bg-foreground/10 px-3 py-2 text-foreground text-sm">
          {turn.question}
        </p>
      </div>
      <div className="space-y-2">
        <TurnAnswer turn={turn} />
        {showResources && <ResourcesButton evidence={turn.citations!} />}
      </div>
    </div>
  );
};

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
  const hydrated = useHydrated();
  const setTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    textareaRef.current = el;
    if (el) {
      resizeTextarea(el);
    }
  }, []);

  const hasContent = value.trim().length > 0;
  const canSubmit = hydrated && hasContent && !busy;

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
              onChange={(e) => {
                resizeTextarea(e.currentTarget);
                onChange(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
              placeholder="Ask a question…"
              ref={setTextarea}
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
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all duration-150 active:scale-95",
                canSubmit
                  ? "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                  : "cursor-default bg-primary/30 text-primary-foreground/60"
              )}
              disabled={!canSubmit}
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
