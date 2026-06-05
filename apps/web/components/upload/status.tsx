"use client";

import { AlertCircleIcon, CheckIcon, FileIcon } from "lucide-react";
import type React from "react";

import type { UploadError } from "@/lib/api";
import { cn } from "@/lib/utils";

export type UploadPhase =
  | "idle"
  | "validating"
  | "uploading"
  | "ingesting"
  | "done"
  | "failed";

const LABEL: Record<Exclude<UploadPhase, "idle">, string> = {
  validating: "Validating file…",
  uploading: "Uploading to storage…",
  ingesting: "Parsing and indexing…",
  done: "Analysis ready",
  failed: "Upload failed",
};

const fmt = (n: number): string => {
  if (n < 1024) return `${n} B`;
  if (n < 1_048_576) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1_048_576).toFixed(1)} MB`;
};

const CORNERS = ["tl", "tr", "bl", "br"] as const;
type Corner = (typeof CORNERS)[number];

const cornerClass: Record<Corner, string> = {
  tl: "top-4 left-4 border-t border-l rounded-tl",
  tr: "top-4 right-4 border-t border-r rounded-tr",
  bl: "bottom-4 left-4 border-b border-l rounded-bl",
  br: "bottom-4 right-4 border-b border-r rounded-br",
};

type BarProps = { phase: Exclude<UploadPhase, "idle"> };

const BarFill = ({ phase }: BarProps) => {
  if (phase === "uploading" || phase === "validating") {
    return (
      <div
        className="h-full w-2/5 rounded-full bg-primary/70"
        style={{ animation: "upload-scan 1.6s ease-in-out infinite" }}
      />
    );
  }
  if (phase === "ingesting") {
    return (
      <div className="h-full w-4/5 animate-pulse rounded-full bg-primary/60" />
    );
  }
  if (phase === "failed") {
    return <div className="h-full w-full rounded-full bg-destructive/50" />;
  }
  return <div className="h-full w-full rounded-full bg-primary/50" />;
};

const Bar = ({ phase }: BarProps) => (
  <div className="h-px w-full overflow-hidden rounded-full bg-border/60">
    <BarFill phase={phase} />
  </div>
);

type Props = {
  phase: Exclude<UploadPhase, "idle">;
  fileName: string | null;
  fileSize: number | null;
  error: UploadError | null;
  message: string | null;
  onReset: () => void;
};

export const UploadProgress = ({
  phase,
  fileName,
  fileSize,
  error,
  message,
  onReset,
}: Props) => {
  const isDone = phase === "done";
  const isFailed = phase === "failed";

  const statusLabel = isFailed
    ? (error?.message ?? message ?? "Something went wrong.")
    : LABEL[phase];

  let cornerColor = "border-border/40";
  if (isDone) cornerColor = "border-primary/50";
  if (isFailed) cornerColor = "border-destructive/40";

  let bgStyle: React.CSSProperties | undefined;
  if (isDone) {
    bgStyle = {
      backgroundImage:
        "radial-gradient(ellipse 80% 55% at 50% 50%, oklch(0.448 0.119 151.328 / 0.08) 0%, transparent 100%)",
    };
  } else if (isFailed) {
    bgStyle = {
      backgroundImage:
        "radial-gradient(ellipse 80% 55% at 50% 50%, oklch(0.577 0.245 27.325 / 0.05) 0%, transparent 100%)",
    };
  }

  return (
    <div
      aria-live="polite"
      className="relative w-full space-y-6 rounded-2xl border border-border/60 bg-card px-6 py-8"
      style={bgStyle}
    >
      {CORNERS.map((pos) => (
        <span
          className={cn(
            "pointer-events-none absolute h-5 w-5 transition-colors duration-300",
            cornerClass[pos],
            cornerColor
          )}
          key={pos}
        />
      ))}

      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg border",
            isDone && "border-primary/20 bg-primary/10",
            isFailed && "border-destructive/20 bg-destructive/[0.08]",
            !(isDone || isFailed) && "border-border/40 bg-muted/40"
          )}
        >
          {isDone && <CheckIcon aria-hidden className="size-4 text-primary" />}
          {isFailed && (
            <AlertCircleIcon aria-hidden className="size-4 text-destructive" />
          )}
          {!(isDone || isFailed) && (
            <FileIcon aria-hidden className="size-4 text-muted-foreground" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-sm">{fileName ?? "—"}</p>
          <p
            className={cn(
              "text-xs",
              isFailed ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {statusLabel}
          </p>
        </div>

        {fileSize != null && (
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground/40 tabular-nums">
            {fmt(fileSize)}
          </span>
        )}
      </div>

      <Bar phase={phase} />

      {(isDone || isFailed) && (
        <div className="flex justify-end">
          <button
            className="text-muted-foreground text-xs underline-offset-2 transition-colors hover:text-foreground hover:underline"
            onClick={onReset}
          >
            {isDone ? "Upload another" : "Try again"}
          </button>
        </div>
      )}
    </div>
  );
};

export const UploadStatus = UploadProgress;
