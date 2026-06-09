"use client";

import { ArrowUpIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Streamdown } from "streamdown";
import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Spinner } from "@/components/ui/spinner";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { useSmoothText } from "@/hooks/use-smooth-text";
import {
  AGENT_MODE_BY_ID,
  AGENT_MODES,
  type AgentMode,
} from "@/lib/agent/mode";
import type { ChatVisual } from "@/lib/assistant/visual";
import { cn } from "@/lib/utils";
import { PixelDiscoBall } from "./ball";
import { ChatVisualList } from "./visual";

/** A single question→answer exchange in an assistant transcript. */
export type Turn = {
  id: string;
  question: string;
  answer?: string;
  citations?: readonly Evidence[];
  visualizations?: readonly ChatVisual[];
  agentMode?: AgentMode;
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
    const color = turn.agentMode
      ? AGENT_MODE_BY_ID[turn.agentMode].accent
      : undefined;

    return (
      <span className="flex items-center gap-2 text-muted-foreground text-sm">
        <ThinkingIndicator className="size-5" color={color} />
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

const TurnView = ({ turn }: { turn: Turn }) => {
  const hasCitations = turn.citations && turn.citations.length > 0;
  const showResources = turn.status === "done" && hasCitations;
  const hasVisualizations =
    turn.visualizations && turn.visualizations.length > 0;
  const mode = turn.agentMode ? AGENT_MODE_BY_ID[turn.agentMode] : undefined;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="flex max-w-[85%] flex-col items-end gap-1.5">
          {mode ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium text-[11px]",
                mode.chipClass
              )}
            >
              <PixelDiscoBall className="size-3.5" type={mode.id} />
              {mode.name}
            </span>
          ) : null}
          <p className="rounded-lg bg-foreground/10 px-3 py-2 text-foreground text-sm">
            {turn.question}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <TurnAnswer turn={turn} />
        {hasVisualizations ? (
          <ChatVisualList visuals={turn.visualizations!} />
        ) : null}
        {showResources ? <EvidenceList evidence={turn.citations!} /> : null}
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
  mode,
  onPick,
}: {
  mode?: AgentMode;
  onPick: (text: string) => void;
}) => {
  const active = mode ? AGENT_MODE_BY_ID[mode] : undefined;
  const examples = active?.examples ?? EXAMPLES;

  return (
    <div className="space-y-3">
      <p className="text-center text-muted-foreground/60 text-xs">
        {active ? `Try ${active.name}` : "Try these examples"}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {examples.map((example) => (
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
};

/** Auto-resizing textarea + send button. Enter submits, Shift+Enter newlines. */
export const Composer = ({
  value,
  onChange,
  onSubmit,
  busy,
  selectedMode,
  onModeChange,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  selectedMode?: AgentMode;
  onModeChange: (mode: AgentMode | undefined) => void;
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const setTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    textareaRef.current = el;
    if (el) {
      resizeTextarea(el);
    }
  }, []);

  const hasContent = value.trim().length > 0;
  const canSubmit = hydrated && hasContent && !busy;
  const activeMode = selectedMode ? AGENT_MODE_BY_ID[selectedMode] : undefined;

  const handleAgentSelect = (agent: AgentMode) => {
    onModeChange(agent);
    setDropdownOpen(false);
    if (value === "/") {
      onChange("");
    }
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleSendMessage = () => {
    onSubmit();
  };

  return (
    <div className="relative mx-auto w-full font-sans" ref={containerRef}>
      <AnimatePresence>
        {dropdownOpen && (
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="absolute right-0 bottom-full left-0 z-50 mb-3 rounded-2xl border border-border bg-card p-3 shadow-none dark:border-white/[0.12]"
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
          >
            <div className="mb-2 select-none px-2 font-semibold text-[11px] text-muted-foreground/60 uppercase tracking-wider">
              Choose Agent
            </div>
            <div className="flex flex-col gap-0.5">
              {AGENT_MODES.map((agent, index) => {
                const isHighlighted = index === highlightedIndex;
                return (
                  <button
                    className={cn(
                      "flex w-full cursor-pointer select-none items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-all duration-150",
                      isHighlighted
                        ? "bg-foreground/[0.04] dark:bg-white/[0.04]"
                        : "bg-transparent hover:bg-foreground/[0.02] dark:hover:bg-white/[0.02]"
                    )}
                    key={agent.id}
                    onClick={() => handleAgentSelect(agent.id)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    type="button"
                  >
                    <PixelDiscoBall type={agent.id} />
                    <div className="flex items-baseline gap-2">
                      <span
                        className={cn(
                          "font-semibold text-[14px]",
                          agent.colorClass
                        )}
                      >
                        {agent.name}
                      </span>
                      <span className="font-normal text-muted-foreground/60 text-xs">
                        {agent.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          "relative z-10 flex cursor-text flex-col items-stretch rounded-2xl border bg-card transition-all duration-200",
          "shadow-sm focus-within:shadow-md hover:shadow-md",
          "border-border dark:border-white/[0.12] dark:shadow-none dark:hover:border-white/20 dark:focus-within:border-white/20"
        )}
      >
        <div className="flex flex-col gap-2 px-3 pt-3 pb-2">
          <div className="flex min-h-[2.5rem] w-full items-center gap-2 pl-1">
            {activeMode ? (
              <button
                className={cn(
                  "flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 rounded-lg py-0.5 pr-2 pl-1.5 font-semibold text-xs transition-opacity hover:opacity-85",
                  activeMode.chipClass
                )}
                onClick={() => {
                  setDropdownOpen(true);
                  setHighlightedIndex(
                    AGENT_MODES.findIndex((mode) => mode.id === selectedMode)
                  );
                  if (textareaRef.current) {
                    textareaRef.current.focus();
                  }
                }}
                type="button"
              >
                <PixelDiscoBall className="size-4" type={activeMode.id} />
                <span>{activeMode.name}</span>
              </button>
            ) : null}
            <textarea
              className="block w-full flex-1 resize-none overflow-hidden border-0 bg-transparent py-1 text-base text-foreground leading-relaxed outline-none placeholder:text-muted-foreground focus:ring-0"
              onBlur={(e) => {
                const next = e.relatedTarget;
                if (
                  !(
                    next instanceof Node && containerRef.current?.contains(next)
                  )
                ) {
                  setDropdownOpen(false);
                }
              }}
              onChange={(e) => {
                const val = e.target.value;
                resizeTextarea(e.currentTarget);
                onChange(val);

                if (val === "/") {
                  setDropdownOpen(true);
                  setHighlightedIndex(0);
                } else if (!val.startsWith("/")) {
                  setDropdownOpen(false);
                }
              }}
              onKeyDown={(e) => {
                if (dropdownOpen) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightedIndex(
                      (prev) => (prev + 1) % AGENT_MODES.length
                    );
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightedIndex(
                      (prev) =>
                        (prev - 1 + AGENT_MODES.length) % AGENT_MODES.length
                    );
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const agent = AGENT_MODES[highlightedIndex];
                    if (agent) {
                      handleAgentSelect(agent.id);
                    }
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setDropdownOpen(false);
                    return;
                  }
                }

                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
                if (
                  e.key === "Backspace" &&
                  value === "" &&
                  selectedMode !== undefined
                ) {
                  e.preventDefault();
                  onModeChange(undefined);
                  onChange("/");
                }
              }}
              placeholder={activeMode?.placeholder ?? "Ask a question..."}
              ref={setTextarea}
              rows={1}
              style={{ minHeight: "1.5em" }}
              value={value}
            />
          </div>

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
              onClick={handleSendMessage}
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
