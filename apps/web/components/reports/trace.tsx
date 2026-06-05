"use client";

import { CheckIcon, XIcon } from "lucide-react";

import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import {
  agentLabel,
  type StepAgent,
  type StepStatus,
} from "@/components/shared/tone";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type TraceStep = {
  _id: string;
  agent?: StepAgent;
  kind: "stage" | "tool" | "claim" | "challenge" | "note";
  status: StepStatus;
  title: string;
  summary?: string;
  evidence: readonly Evidence[];
  order: number;
};

const NODE_BASE =
  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full ring-4 ring-background transition-colors";

const Node = ({ status }: { status: StepStatus }) => {
  if (status === "succeeded") {
    return (
      <span className={cn(NODE_BASE, "bg-foreground/10 text-foreground/70")}>
        <CheckIcon aria-hidden className="size-3.5" />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span
        className={cn(NODE_BASE, "bg-destructive/15 text-destructive")}
        data-status="failed"
      >
        <XIcon aria-hidden className="size-3.5" />
      </span>
    );
  }
  return (
    <span className={cn(NODE_BASE, "bg-foreground text-background")}>
      <Spinner className="size-3.5" />
    </span>
  );
};

const StepRow = ({ step, last }: { step: TraceStep; last: boolean }) => {
  const active = step.status === "started";

  return (
    <li className="relative flex gap-3.5">
      {last ? null : (
        <span
          aria-hidden
          className="absolute top-6 bottom-0 left-3 w-px -translate-x-1/2 bg-foreground/10"
        />
      )}
      <Node status={step.status} />
      <div
        className={cn(
          "min-w-0 flex-1 space-y-1.5 pb-6",
          active && "animate-pulse"
        )}
      >
        <div className="flex items-center gap-2">
          {step.agent ? (
            <span className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
              {agentLabel[step.agent]}
            </span>
          ) : null}
          <span
            className={cn(
              "font-medium text-sm leading-snug",
              step.status === "failed" && "text-destructive"
            )}
          >
            {step.title}
          </span>
        </div>
        {step.summary ? (
          <p className="text-muted-foreground text-xs leading-relaxed">
            {step.summary}
          </p>
        ) : null}
        {step.evidence.length > 0 ? (
          <EvidenceList className="pt-0.5" evidence={step.evidence} />
        ) : null}
      </div>
    </li>
  );
};

/**
 * Vertical agent-step timeline rendered live as a report job runs. Steps arrive
 * ordered by `order`; the in-flight step (`status === "started"`) shimmers with
 * a spinner node, completed steps show a check, failures an ✕.
 */
export const Trace = ({ steps }: { steps: readonly TraceStep[] }) => {
  if (steps.length === 0) {
    return (
      <div className="flex items-center gap-2.5 py-2 text-muted-foreground text-sm">
        <Spinner className="size-4" />
        Spinning up the analysis pipeline…
      </div>
    );
  }

  const ordered = [...steps].sort((a, b) => a.order - b.order);

  return (
    <ol className="space-y-0">
      {ordered.map((step, index) => (
        <StepRow
          key={step._id}
          last={index === ordered.length - 1}
          step={step}
        />
      ))}
    </ol>
  );
};
