import {
  CheckCircle2Icon,
  CircleAlertIcon,
  CircleDashedIcon,
  LoaderIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type UploadPhase =
  | "idle"
  | "validating"
  | "uploading"
  | "ingesting"
  | "done"
  | "failed";

type UploadStatusProps = {
  fileName: string | null;
  phase: UploadPhase;
  message?: string | null;
};

const PHASE_LABEL: Record<UploadPhase, string> = {
  idle: "Waiting for a file",
  validating: "Validating",
  uploading: "Uploading",
  ingesting: "Analysing",
  done: "Ready",
  failed: "Failed",
};

const PhaseIcon = ({ phase }: { phase: UploadPhase }) => {
  if (phase === "done") {
    return <CheckCircle2Icon aria-hidden className="size-4 text-emerald-500" />;
  }
  if (phase === "failed") {
    return <CircleAlertIcon aria-hidden className="size-4 text-destructive" />;
  }
  if (phase === "idle") {
    return (
      <CircleDashedIcon aria-hidden className="size-4 text-muted-foreground" />
    );
  }
  return (
    <LoaderIcon aria-hidden className="size-4 animate-spin text-primary" />
  );
};

export const UploadStatus = ({
  fileName,
  message,
  phase,
}: UploadStatusProps) => (
  <div
    aria-live="polite"
    className={cn(
      "flex items-start gap-3 rounded-lg border bg-card px-3 py-2 text-sm",
      phase === "failed" && "border-destructive/50",
      phase === "done" && "border-emerald-500/50"
    )}
    data-slot="upload-status"
  >
    <PhaseIcon phase={phase} />
    <div className="grid gap-0.5">
      <span className="font-medium">{PHASE_LABEL[phase]}</span>
      <span className="text-muted-foreground text-xs">
        {fileName ?? "No file selected yet."}
        {message ? ` — ${message}` : ""}
      </span>
    </div>
  </div>
);
