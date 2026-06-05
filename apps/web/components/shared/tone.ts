/**
 * Single source of truth mapping backend enum literals → `Badge` tone. Keyed off
 * the validators in `packages/api/convex/tables/validators.table.ts` — keep these
 * in sync with that file, never with the (possibly stale) API docs.
 */

import type { VariantProps } from "class-variance-authority";
import type { badgeVariants } from "@/components/ui/badge";

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export type RunStatus = "processing" | "ready" | "failed";
export type ReportStatus = "generating" | "ready" | "failed";
export type FindingStatus = "open" | "acknowledged" | "resolved";
export type Verdict = "passed" | "failed" | "inconclusive";
export type Severity = "low" | "medium" | "high" | "critical";
export type JobStatus = "queued" | "running" | "done" | "failed";
export type StepStatus = "started" | "succeeded" | "failed";
export type StepAgent = "lead" | "detector" | "correlator" | "skeptic";

export const runStatusTone: Record<RunStatus, BadgeVariant> = {
  processing: "secondary",
  ready: "outline",
  failed: "destructive",
};

export const reportStatusTone: Record<ReportStatus, BadgeVariant> = {
  generating: "secondary",
  ready: "outline",
  failed: "destructive",
};

export const findingStatusTone: Record<FindingStatus, BadgeVariant> = {
  open: "secondary",
  acknowledged: "outline",
  resolved: "ghost",
};

export const verdictTone: Record<Verdict, BadgeVariant> = {
  passed: "default",
  failed: "destructive",
  inconclusive: "secondary",
};

export const severityTone: Record<Severity, BadgeVariant> = {
  low: "ghost",
  medium: "outline",
  high: "secondary",
  critical: "destructive",
};

/** Extra emphasis for the most severe levels, layered over the badge variant. */
export const severityAccent: Record<Severity, string> = {
  low: "",
  medium: "",
  high: "text-amber-600 dark:text-amber-500",
  critical: "",
};

export const jobStatusTone: Record<JobStatus, BadgeVariant> = {
  queued: "ghost",
  running: "secondary",
  done: "outline",
  failed: "destructive",
};

export const stepStatusTone: Record<StepStatus, BadgeVariant> = {
  started: "secondary",
  succeeded: "outline",
  failed: "destructive",
};

/** Human label for an agent role. */
export const agentLabel: Record<StepAgent, string> = {
  lead: "Lead",
  detector: "Detector",
  correlator: "Correlator",
  skeptic: "Skeptic",
};
