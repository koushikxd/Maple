"use client";

import { AlertCircleIcon } from "lucide-react";
import { VerdictMix } from "@/components/dashboard/breakdowns";
import { PerformanceTrend } from "@/components/dashboard/performance-trend";
import { RunsTable } from "@/components/dashboard/runs";
import { ThroughputBar } from "@/components/dashboard/throughput-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveProjectId, useDashboard } from "@/lib/api";
import type { ChatVisual } from "@/lib/assistant/visual";

const titleOf = (visual: ChatVisual): string => {
  if (visual.kind === "performanceTrend") {
    return "Performance trend";
  }
  if (visual.kind === "verdictMix") {
    return "Report verdicts";
  }
  if (visual.kind === "throughput") {
    return "Request volume";
  }
  return "Recent runs";
};

const uniqueTrendOf = <T extends { startedAt: number }>(
  trend: readonly T[]
): T[] => {
  const seen = new Set<number>();
  return trend.filter((point) => {
    if (seen.has(point.startedAt)) {
      return false;
    }
    seen.add(point.startedAt);
    return true;
  });
};

const ChatVisualSkeleton = () => (
  <div className="rounded-xl border border-border/70 bg-card/60 p-4">
    <Skeleton className="mb-4 h-4 w-36" />
    <Skeleton className="h-44 w-full rounded-lg" />
  </div>
);

const ChatVisualEmpty = ({ title }: { title: string }) => (
  <div className="flex min-h-32 items-center gap-3 rounded-xl border border-border/70 bg-muted/20 p-4 text-muted-foreground text-sm">
    <AlertCircleIcon className="size-4 shrink-0" />
    <span>{title} is not available for this project yet.</span>
  </div>
);

const ChatVisualCard = ({ visual }: { visual: ChatVisual }) => {
  const projectId = useActiveProjectId();
  const data = useDashboard(projectId, visual.range);
  const title = titleOf(visual);

  if (data === undefined) {
    return <ChatVisualSkeleton />;
  }

  if (!data.hasRuns) {
    return <ChatVisualEmpty title={title} />;
  }

  const uniqueTrend = uniqueTrendOf(data.trend);

  if (visual.kind === "performanceTrend") {
    return <PerformanceTrend trend={uniqueTrend} />;
  }

  if (visual.kind === "verdictMix") {
    return <VerdictMix verdicts={data.verdicts} />;
  }

  if (visual.kind === "throughput") {
    return <ThroughputBar range={visual.range} trend={data.trend} />;
  }

  return <RunsTable runs={data.runs.slice(0, visual.limit)} />;
};

export const ChatVisualList = ({
  visuals,
}: {
  visuals: readonly ChatVisual[];
}) => (
  <div className="space-y-3 pt-1">
    {visuals.map((visual) => (
      <ChatVisualCard key={JSON.stringify(visual)} visual={visual} />
    ))}
  </div>
);
