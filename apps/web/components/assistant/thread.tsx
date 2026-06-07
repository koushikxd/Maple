"use client";

import { ArrowUpIcon, FileTextIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";

import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Spinner } from "@/components/ui/spinner";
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
  "Is the latest regression signal or noise?",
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

const TurnAnswer = ({ turn }: { turn: Turn }) => {
  if (turn.status === "pending" && !turn.answer) {
    return (
      <span className="flex items-center gap-2 text-muted-foreground text-sm">
        <Spinner className="size-3.5" />
        Thinking…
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
    <Streamdown className="text-foreground/90 text-sm leading-relaxed [&>:first-child]:mt-0 [&>:last-child]:mb-0">
      {turn.answer ?? ""}
    </Streamdown>
  );
};

const TurnView = ({ turn }: { turn: Turn }) => (
  <div className="space-y-2.5">
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-muted px-3 py-2 text-foreground text-sm">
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
    <p className="text-center text-muted-foreground/60 text-xs">
      Try these examples
    </p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {EXAMPLES.map((example) => (
        <button
          className="rounded-xl border border-foreground/8 px-3.5 py-2.5 text-left text-muted-foreground text-sm transition-all duration-150 hover:border-foreground/15 hover:bg-muted/60 hover:text-foreground dark:border-white/8 dark:hover:border-white/15 dark:hover:bg-white/[0.04]"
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

type AttachedFile = {
  id: string;
  name: string;
  file: File;
  preview: string | null; // object URL for images, null otherwise
  isImage: boolean;
};

/** Textarea + send button with file attach, image previews, and drag-and-drop. */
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const dragCounter = useRef(0);

  // auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 384)}px`;
  }, [value]);

  // revoke all object URLs on unmount
  useEffect(
    () => () => {
      for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const addFiles = useCallback((incoming: FileList | File[]) => {
    const next = Array.from(incoming).map((file) => {
      const isImage = file.type.startsWith("image/");
      return {
        id: crypto.randomUUID(),
        name: file.name,
        file,
        isImage,
        preview: isImage ? URL.createObjectURL(file) : null,
      };
    });
    setFiles((prev) => [...prev, ...next]);
  }, []);

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((f) => f.id !== id);
    });
  };

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current += 1;
    if (dragCounter.current === 1) setDragging(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current === 0) setDragging(false);
  };
  const onDragOver = (e: React.DragEvent) => e.preventDefault();
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setDragging(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  };

  const hasContent = value.trim().length > 0 || files.length > 0;
  const images = files.filter((f) => f.isImage);
  const docs = files.filter((f) => !f.isImage);

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: drag-and-drop file container
    // biome-ignore lint/a11y/noStaticElementInteractions: drag-and-drop file container
    <div
      className="relative mx-auto w-full font-sans"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div
        className={cn(
          "relative z-10 flex cursor-text flex-col items-stretch rounded-2xl border bg-card transition-all duration-200",
          "shadow-sm focus-within:shadow-md hover:shadow-md",
          "dark:shadow-none dark:hover:border-white/20 dark:focus-within:border-white/20",
          dragging
            ? "border-primary/60 bg-primary/[0.03] shadow-md dark:border-primary/40"
            : "border-border dark:border-white/[0.12]"
        )}
      >
        {/* drag overlay */}
        <div
          className={cn(
            "pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl transition-opacity duration-200",
            dragging ? "opacity-100" : "opacity-0"
          )}
        >
          <div className="absolute inset-[3px] rounded-[14px] border-2 border-primary/40 border-dashed" />
          <span className="relative font-medium text-muted-foreground text-sm">
            Drop files here
          </span>
        </div>

        <div
          className={cn(
            "flex flex-col gap-2 px-3 pt-3 pb-2",
            dragging && "opacity-20"
          )}
        >
          {/* image previews */}
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-0.5">
              {images.map((f) => (
                <div
                  className="group fade-in zoom-in-95 relative animate-in duration-200"
                  key={f.id}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {/* biome-ignore lint/performance/noImgElement: temporary object URL preview */}
                  {/* biome-ignore lint/correctness/useImageSize: size is dynamic */}
                  <img
                    alt={f.name}
                    className="h-16 w-16 rounded-xl border border-border object-cover dark:border-white/10"
                    src={f.preview!}
                  />
                  <button
                    aria-label={`Remove ${f.name}`}
                    className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100"
                    onClick={() => removeFile(f.id)}
                    type="button"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* doc chips */}
          {docs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-0.5">
              {docs.map((f) => (
                <span
                  className="fade-in zoom-in-95 flex animate-in items-center gap-1.5 rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs duration-200 dark:border-white/10"
                  key={f.id}
                >
                  <FileTextIcon
                    aria-hidden
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="max-w-[140px] truncate text-foreground/80">
                    {f.name}
                  </span>
                  <button
                    aria-label={`Remove ${f.name}`}
                    className="ml-0.5 rounded text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => removeFile(f.id)}
                    type="button"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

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

          {/* toolbar */}
          <div className="flex w-full items-center justify-between">
            <button
              aria-label="Attach file"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <PaperclipIcon aria-hidden className="h-4 w-4" />
            </button>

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

      <input
        className="hidden"
        multiple
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
        ref={fileInputRef}
        type="file"
      />
    </div>
  );
};
