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
  processing: "info",
  ready: "success",
  failed: "destructive",
};

export const reportStatusTone: Record<ReportStatus, BadgeVariant> = {
  generating: "info",
  ready: "success",
  failed: "destructive",
};

export const findingStatusTone: Record<FindingStatus, BadgeVariant> = {
  open: "warning",
  acknowledged: "info",
  resolved: "success",
};

export const verdictTone: Record<Verdict, BadgeVariant> = {
  passed: "success",
  failed: "destructive",
  inconclusive: "warning",
};

/**
 * Human label for a verdict. A verdict is the analysis *finding*, not the health
 * of the run — `failed` means a regression was detected, not that the report or
 * run errored (those use {@link reportStatusTone}/{@link runStatusTone}). Keep the
 * copy free of the word "failed" so the result never reads as a system error.
 */
export const verdictLabel: Record<Verdict, string> = {
  passed: "Passed",
  failed: "Regression detected",
  inconclusive: "Inconclusive",
};

export const severityTone: Record<Severity, BadgeVariant> = {
  low: "outline",
  medium: "info",
  high: "warning",
  critical: "destructive",
};

export const jobStatusTone: Record<JobStatus, BadgeVariant> = {
  queued: "ghost",
  running: "info",
  done: "success",
  failed: "destructive",
};

export const stepStatusTone: Record<StepStatus, BadgeVariant> = {
  started: "info",
  succeeded: "success",
  failed: "destructive",
};

/** Human label for an agent role. */
export const agentLabel: Record<StepAgent, string> = {
  lead: "Lead",
  detector: "Detector",
  correlator: "Correlator",
  skeptic: "Skeptic",
};
